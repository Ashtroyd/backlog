import { timingSafeEqual } from "node:crypto";
import { missingMailEnv } from "@/lib/server/mail";
import { runEmailJobs } from "@/lib/server/email-run";

export const maxDuration = 300;

function authorized(request: Request) {
  const secret = process.env.CRON_SECRET;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return !!secret && given.length === expected.length && timingSafeEqual(given, expected);
}

/** Daily email job, called by Vercel Cron (see vercel.json). A no-op until mail is configured. */
export async function GET(request: Request) {
  if (!authorized(request)) return Response.json({ error: "unauthorized" }, { status: 401 });
  const missing = missingMailEnv();
  if (missing.length) {
    console.log(JSON.stringify({ event: "email_not_configured", missing }));
    return Response.json({ skipped: "not_configured", missing }, { headers: { "Cache-Control": "no-store" } });
  }
  try {
    const summary = await runEmailJobs({ deadline: Date.now() + 240_000 });
    console.log(JSON.stringify({ event: "email_run", ...summary }));
    return Response.json(summary, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error(JSON.stringify({ event: "email_run_failed", reason: error instanceof Error ? error.message : "unknown" }));
    return Response.json({ error: "run_failed" }, { status: 500 });
  }
}
