import { clientForRequest, fetchOwnedGames, fetchPlayerSummary, resolveSteamId, steamKey } from "@/lib/server/steam";
import { runSteamSync } from "@/lib/server/steam-run";

export const maxDuration = 60;

const PRIVATE_MESSAGE =
  "That profile's game details are private. In Steam, open Edit Profile → Privacy Settings, set \"Game details\" to Public, then try again.";

/**
 * POST /api/steam/link { id }: link a Steam profile (vanity name, SteamID64
 * or profile URL) to the signed-in user, and take the first sync, which only
 * records current totals.
 */
export async function POST(request: Request) {
  if (!steamKey()) return Response.json({ error: "not_configured", message: "Steam isn't set up on this server." }, { status: 501 });
  const caller = await clientForRequest(request);
  if (!caller) return Response.json({ error: "unauthorized" }, { status: 401 });
  const { db, userId } = caller;

  const body = await request.json().catch(() => null);
  const raw = typeof body?.id === "string" ? body.id.slice(0, 200) : "";
  if (!raw.trim()) return Response.json({ error: "missing_id", message: "Enter your Steam profile." }, { status: 400 });

  try {
    const steamId = await resolveSteamId(raw);
    if (!steamId) return Response.json({ error: "not_found", message: "Couldn't find that Steam profile." }, { status: 404 });
    // Check the games are visible before saving anything.
    if (!(await fetchOwnedGames(steamId))) return Response.json({ error: "private", message: PRIVATE_MESSAGE }, { status: 403 });
    const player = await fetchPlayerSummary(steamId);

    // A different profile starts a fresh baseline.
    const { data: existing } = await db.from("steam_links").select("steam_id,pause_after_days").eq("user_id", userId).maybeSingle();
    if (existing && existing.steam_id !== steamId) await db.from("steam_playtime").delete().eq("user_id", userId);
    const { error } = await db.from("steam_links").upsert(
      { user_id: userId, steam_id: steamId, persona_name: player.name, avatar_url: player.avatar, linked_at: new Date().toISOString(), last_synced_at: null, last_status: null },
      { onConflict: "user_id" },
    );
    if (error) return Response.json({ error: "save_failed", message: "Couldn't save the link. Try again." }, { status: 502 });

    // A fresh link starts with auto-pause at a month; a re-link keeps the choice.
    const pauseAfterDays = existing ? (existing.pause_after_days ?? null) : 30;
    const result = await runSteamSync(db, userId, steamId, new Date().toISOString().slice(0, 10), pauseAfterDays);
    return Response.json({ steamId, personaName: player.name, avatarUrl: player.avatar, ...result }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error(JSON.stringify({ event: "steam_link_failed", reason: err instanceof Error ? err.message : "unknown" }));
    return Response.json({ error: "link_failed", message: "Steam didn't answer. Try again in a minute." }, { status: 502 });
  }
}
