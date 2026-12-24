import { clientForRequest, steamKey } from "@/lib/server/steam";
import { runSteamSync } from "@/lib/server/steam-run";

export const maxDuration = 60;

/** Don't ask Steam more often than this, however often the app opens. */
const MIN_INTERVAL_MS = 60_000;

/**
 * POST /api/steam/sync: log what the signed-in user played on Steam since
 * the last sync. Called when the app opens (if the last sync is a few hours
 * old) and from "Sync now".
 */
export async function POST(request: Request) {
  if (!steamKey()) return Response.json({ error: "not_configured" }, { status: 501 });
  const caller = await clientForRequest(request);
  if (!caller) return Response.json({ error: "unauthorized" }, { status: 401 });
  const { db, userId } = caller;

  const { data: link, error } = await db.from("steam_links").select("steam_id,last_synced_at,pause_after_days").eq("user_id", userId).maybeSingle();
  if (error) return Response.json({ error: "unavailable" }, { status: 502 });
  if (!link) return Response.json({ error: "not_linked" }, { status: 404 });
  if (link.last_synced_at && Date.now() - Date.parse(link.last_synced_at) < MIN_INTERVAL_MS) {
    return Response.json({ status: "recent", logged: [] }, { headers: { "Cache-Control": "no-store" } });
  }

  try {
    const result = await runSteamSync(db, userId, link.steam_id, new Date().toISOString().slice(0, 10), link.pause_after_days ?? null);
    return Response.json(result, { status: result.status === "private" ? 403 : 200, headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error(JSON.stringify({ event: "steam_sync_failed", reason: err instanceof Error ? err.message : "unknown" }));
    await db.from("steam_links").update({ last_status: "failed" }).eq("user_id", userId);
    return Response.json({ error: "sync_failed" }, { status: 502 });
  }
}
