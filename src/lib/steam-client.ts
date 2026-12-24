"use client";

import { supabase } from "./supabase";
import { planSteamImport, steamSuggestions, syncSummary, type PlaytimeRow } from "./steam-sync";

export type SteamLink = {
  steam_id: string;
  pause_after_days: 14 | 30 | null;
  persona_name: string | null;
  avatar_url: string | null;
  linked_at: string;
  last_synced_at: string | null;
  last_status: "ok" | "private" | "failed" | null;
};

/** Auto-sync when the app opens and the last sync is older than this. */
export const AUTO_SYNC_AFTER_MS = 3 * 60 * 60 * 1000;

type Listener = () => void;
const openListeners = new Set<Listener>();
const syncListeners = new Set<Listener>();
/** Open the Steam sheet from anywhere (the account sheet, the Home card). */
export const openSteam = () => openListeners.forEach((fn) => fn());
export function onSteamOpen(fn: Listener) { openListeners.add(fn); return () => { openListeners.delete(fn); }; }
/** Anything showing Steam data refreshes after a sync or a link change. */
export const steamChanged = () => syncListeners.forEach((fn) => fn());
export function onSteamChange(fn: Listener) { syncListeners.add(fn); return () => { syncListeners.delete(fn); }; }

export async function loadSteamLink(userId: string): Promise<SteamLink | null> {
  const { data, error } = await supabase.from("steam_links")
    .select("steam_id,persona_name,avatar_url,linked_at,last_synced_at,last_status,pause_after_days")
    .eq("user_id", userId).maybeSingle();
  if (error) throw error;
  return data as SteamLink | null;
}

async function post(path: string, body: unknown = {}) {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { ok: false, status: 401, data: { message: "You're signed out." } };
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  return { ok: res.ok, status: res.status, data: await res.json().catch(() => ({})) };
}

export async function linkSteam(id: string) {
  const r = await post("/api/steam/link", { id });
  steamChanged();
  return r.ok
    ? { error: null, summary: syncSummary(r.data?.logged ?? [], { paused: r.data?.paused, resumed: r.data?.resumed, pauseAfterDays: r.data?.pauseAfterDays, recent: true }) }
    : { error: (r.data?.message as string) ?? "Couldn't link Steam. Try again.", summary: null };
}

/** Runs a sync; returns the toast line (or null) and whether the profile is private. */
export async function syncSteam(): Promise<{ summary: string | null; status: "ok" | "private" | "failed" | "recent" | "not_linked" }> {
  const r = await post("/api/steam/sync");
  steamChanged();
  if (r.status === 404) return { summary: null, status: "not_linked" };
  if (r.status === 403) return { summary: null, status: "private" };
  if (!r.ok) return { summary: null, status: "failed" };
  const summary = syncSummary(r.data?.logged ?? [], { paused: r.data?.paused, resumed: r.data?.resumed, pauseAfterDays: r.data?.pauseAfterDays });
  return { summary, status: r.data?.status === "recent" ? "recent" : "ok" };
}

export async function unlinkSteam(userId: string): Promise<{ error: string | null }> {
  const a = await supabase.from("steam_playtime").delete().eq("user_id", userId);
  const b = await supabase.from("steam_links").delete().eq("user_id", userId);
  steamChanged();
  return { error: a.error || b.error ? "Couldn't unlink Steam. Try again." : null };
}

/** Recently played Steam games that aren't in the library yet. */
export async function loadSteamSuggestions(userId: string): Promise<PlaytimeRow[]> {
  const since = new Date(Date.now() - 14 * 86_400_000).toISOString();
  const [{ data: rows, error }, games] = await Promise.all([
    supabase.from("steam_playtime").select("appid,name,minutes,last_played,dismissed")
      .eq("user_id", userId).eq("dismissed", false).gte("last_played", since)
      .order("last_played", { ascending: false }).limit(50),
    libraryGames(userId),
  ]);
  if (error) throw error;
  return steamSuggestions((rows ?? []) as PlaytimeRow[], games);
}

async function all<T>(query: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: unknown }>): Promise<T[]> {
  const rows: T[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await query(offset, offset + 999);
    if (error) throw error;
    rows.push(...((data ?? []) as T[]));
    if (!data || data.length < 1000) return rows;
  }
}

/** When each Steam game was last played, as of the last sync. */
export type PlayedRow = Pick<PlaytimeRow, "appid" | "name" | "last_played">;
export const loadPlayed = (userId: string) =>
  all<PlayedRow>((from, to) => supabase.from("steam_playtime").select("appid,name,last_played")
    .eq("user_id", userId).order("appid").range(from, to));

const libraryGames = (userId: string) =>
  all<{ external_id: string; title: string }>((from, to) => supabase.from("items").select("id,external_id,title")
    .eq("user_id", userId).eq("media_type", "game").order("id").range(from, to));

/** Owned Steam games not in the library yet, from the totals saved at the last sync. */
export async function loadSteamImport(userId: string) {
  const [rows, games] = await Promise.all([
    all<PlaytimeRow>((from, to) => supabase.from("steam_playtime").select("appid,name,minutes,last_played,dismissed")
      .eq("user_id", userId).order("appid").range(from, to)),
    libraryGames(userId),
  ]);
  return planSteamImport(rows, games);
}

/** Adds Steam games in one go (chunked), with hours and a starting status. */
export async function importSteamGames(userId: string, games: ReturnType<typeof planSteamImport>): Promise<{ added: number; error: string | null }> {
  const now = new Date().toISOString();
  let added = 0;
  for (let i = 0; i < games.length; i += 200) {
    const rows = games.slice(i, i + 200).map((g) => ({
      user_id: userId,
      media_type: "game",
      external_id: g.appid,
      title: g.name,
      cover_url: steamCover(g.appid),
      release_year: null,
      genres: [],
      meta: {},
      status: g.status,
      hours_played: g.minutes > 0 ? Math.round((g.minutes / 60) * 10) / 10 : null,
      started_at: g.status === "backlog" ? null : g.last_played?.slice(0, 10) ?? null,
      created_at: now,
      updated_at: now,
    }));
    const { error } = await supabase.from("items").upsert(rows, { onConflict: "user_id,media_type,external_id", ignoreDuplicates: true });
    if (error) { steamChanged(); return { added, error: "Some games didn't import. Try again to add the rest." }; }
    added += rows.length;
  }
  steamChanged();
  return { added, error: null };
}

export const steamCover = (appid: string) =>
  `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${appid}/library_600x900.jpg`;

/** Adds a Steam game as Playing, with its hours so far. */
export async function addSteamGame(userId: string, game: PlaytimeRow): Promise<{ error: string | null }> {
  const { error } = await supabase.from("items").insert({
    user_id: userId,
    media_type: "game",
    external_id: game.appid,
    title: game.name,
    cover_url: steamCover(game.appid),
    release_year: null,
    genres: [],
    meta: {},
    status: "in_progress",
    hours_played: Math.round((game.minutes / 60) * 10) / 10,
    started_at: game.last_played?.slice(0, 10) ?? null,
  });
  steamChanged();
  if (error) return { error: error.code === "23505" ? null : "Couldn't add that game. Try again." };
  return { error: null };
}

export async function dismissSteamGame(userId: string, appid: string) {
  const { error } = await supabase.from("steam_playtime").update({ dismissed: true }).eq("user_id", userId).eq("appid", appid);
  steamChanged();
  return { error: error ? "Couldn't hide that game." : null };
}

export async function setPauseAfter(userId: string, days: 14 | 30 | null): Promise<{ error: string | null }> {
  const { error } = await supabase.from("steam_links").update({ pause_after_days: days }).eq("user_id", userId);
  steamChanged();
  return { error: error ? "Couldn't save that setting. Try again." : null };
}
