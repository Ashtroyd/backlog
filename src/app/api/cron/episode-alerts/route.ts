import { timingSafeEqual } from "node:crypto";
import { missingAlertEnv, runEpisodeAlerts } from "@/lib/server/episode-alerts";

// Long enough to check a few hundred titles against rate-limited sources.
export const maxDuration = 300;

function authorized(request: Request) {
  const secret = process.env.CRON_SECRET;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return !!secret && given.length === expected.length && timingSafeEqual(given, expected);
}

/** Called by Vercel Cron (see vercel.json), which sends `Authorization: Bearer $CRON_SECRET`. */
export async function GET(request: Request) {
  if (!authorized(request)) return Response.json({ error: "unauthorized" }, { status: 401 });
  const missing = missingAlertEnv();
  if (missing.length) {
    console.warn(JSON.stringify({ event: "episode_alerts_not_configured", missing }));
    return Response.json({ error: "not_configured", missing }, { status: 503 });
  }
  try {
    const summary = await runEpisodeAlerts({ deadline: Date.now() + 240_000 });
    console.log(JSON.stringify({ event: "episode_alerts_run", ...summary }));
    return Response.json(summary, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error(JSON.stringify({ event: "episode_alerts_failed", reason: error instanceof Error ? error.message : "unknown" }));
    return Response.json({ error: "run_failed" }, { status: 500 });
  }
}
