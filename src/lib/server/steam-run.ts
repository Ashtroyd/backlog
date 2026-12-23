import type { SupabaseClient } from "@supabase/supabase-js";
import { planSteamSync, type PauseAfterDays, type PlaytimeRow, type SyncItem } from "../steam-sync";
import { entryId, fetchOwnedGames } from "./steam";

const PAGE = 1000;

async function all<T>(query: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: unknown }>): Promise<T[]> {
  const rows: T[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await query(offset, offset + PAGE - 1);
    if (error) throw error;
    rows.push(...((data ?? []) as T[]));
    if (!data || data.length < PAGE) return rows;
  }
}

export type SyncResult =
  | { status: "ok"; baseline: boolean; logged: { title: string; minutes: number }[]; paused: string[]; resumed: string[]; pauseAfterDays: PauseAfterDays; games: number }
  | { status: "private" };

/**
 * One sync for the caller: read Steam's totals, compare with the last ones
 * seen, log the difference to the diary, lift hours, and store the new totals.
 * Runs entirely as the signed-in user (row level security applies).
 */
export async function runSteamSync(
  db: SupabaseClient, userId: string, steamId: string, today: string, pauseAfterDays: PauseAfterDays = null,
): Promise<SyncResult> {
  const games = await fetchOwnedGames(steamId);
  const stamp = new Date().toISOString();
  if (!games) {
    await db.from("steam_links").update({ last_synced_at: stamp, last_status: "private" }).eq("user_id", userId);
    return { status: "private" };
  }

  const [previous, library] = await Promise.all([
    all<PlaytimeRow>((from, to) => db.from("steam_playtime").select("appid,name,minutes,last_played,dismissed")
      .eq("user_id", userId).order("appid").range(from, to)),
    all<SyncItem>((from, to) => db.from("items").select("id,external_id,title,status,hours_played,updated_at")
      .eq("user_id", userId).eq("media_type", "game").order("id").range(from, to)),
  ]);
  const plan = planSteamSync(games, previous, library, today, { pauseAfterDays });

  const logged: { title: string; minutes: number }[] = [];
  for (const entry of plan.entries) {
    const { error } = await db.rpc("log_diary_entry", {
      p_request_id: entryId(userId, entry.key),
      p_item_id: entry.itemId,
      p_logged_on: entry.loggedOn,
      p_minutes: entry.minutes,
      p_note: "Synced from Steam",
      p_rewatch: entry.replay,
      p_finished: false,
    });
    if (error) throw new Error("diary_write_failed");
    logged.push({ title: entry.title, minutes: entry.minutes });
  }
  for (const { itemId, hours } of plan.hours) {
    const { error } = await db.from("items").update({ hours_played: hours }).eq("id", itemId).eq("user_id", userId);
    if (error) throw new Error("hours_write_failed");
  }
  // Status moves are guarded on the status they expect, so an edit made
  // meanwhile wins.
  for (const [moves, from, to] of [[plan.resume, "on_hold", "in_progress"], [plan.pause, "in_progress", "on_hold"]] as const) {
    for (const { itemId } of moves) {
      // A resumed game was just stamped by its logged session; an older stamp
      // here would drop it behind the other games in this sync.
      const { error } = await db.from("items").update(to === "on_hold" ? { status: to, updated_at: stamp } : { status: to })
        .eq("id", itemId).eq("user_id", userId).eq("status", from);
      if (error) throw new Error("status_write_failed");
    }
  }
  // Totals last, so a failure above leaves them to be logged next time.
  for (let i = 0; i < plan.snapshot.length; i += 500) {
    const rows = plan.snapshot.slice(i, i + 500).map((row) => ({ ...row, user_id: userId, updated_at: stamp }));
    const { error } = await db.from("steam_playtime").upsert(rows, { onConflict: "user_id,appid" });
    if (error) throw new Error("playtime_write_failed");
  }
  await db.from("steam_links").update({ last_synced_at: stamp, last_status: "ok" }).eq("user_id", userId);
  return {
    status: "ok", baseline: plan.baseline, logged, games: games.length, pauseAfterDays,
    paused: plan.pause.map((p) => p.title), resumed: plan.resume.map((r) => r.title),
  };
}
