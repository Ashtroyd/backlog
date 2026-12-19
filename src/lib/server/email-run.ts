import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { loadYear } from "../year-data";
import { buildYearStory, UNLOCK_AT } from "../year-story";
import { unsubscribeToken, type EmailKind } from "./email-tokens";
import { emailSigningSecret, sendMail, siteUrl } from "./mail";
import { yearRecapEmail } from "./year-recap-email";

/** Resend's free tier allows 100 emails a day; leave room for sign-in mail. */
export const DAILY_SEND_CAP = 80;
/** Year recaps go out in the first week of January (UTC), for the year before. */
export function recapYearFor(now: Date): number | null {
  return now.getUTCMonth() === 0 && now.getUTCDate() <= 7 ? now.getUTCFullYear() - 1 : null;
}

export const serviceClient = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

type Recipient = { id: string; email: string; name: string | null };

async function recipients(db: SupabaseClient): Promise<Recipient[]> {
  const users: Recipient[] = [];
  for (let page = 1; ; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    for (const u of data.users) if (u.email && u.email_confirmed_at) users.push({ id: u.id, email: u.email, name: null });
    if (data.users.length < 1000) break;
  }
  const { data: profiles } = await db.from("profiles").select("id,display_name");
  const names = new Map((profiles ?? []).map((p) => [p.id as string, p.display_name as string]));
  return users.map((u) => ({ ...u, name: names.get(u.id) ?? null }));
}

export const unsubscribeUrl = (userId: string, kind: EmailKind) =>
  `${siteUrl()}/api/email/unsubscribe?t=${unsubscribeToken(userId, kind, emailSigningSecret())}`;

/** Build and send one year recap. `preview` marks the subject and skips the quiet-year check. */
export async function sendYearRecap(db: SupabaseClient, to: Recipient, year: number, preview = false): Promise<"sent" | "quiet"> {
  const data = await loadYear(db, to.id, year);
  const story = buildYearStory(year, data.items, data.entries, data.sessions);
  if (!preview && story.activity < UNLOCK_AT) return "quiet";
  const mail = yearRecapEmail({
    story,
    name: to.name,
    yearUrl: `${siteUrl()}/year?y=${year}`,
    unsubscribeUrl: unsubscribeUrl(to.id, "year_recap"),
    preview,
  });
  await sendMail({ to: to.email, ...mail, unsubscribeUrl: unsubscribeUrl(to.id, "year_recap"), idempotencyKey: preview ? undefined : `year_recap/${to.id}/${year}` });
  return "sent";
}

export type EmailRunSummary = { recapYear: number | null; sent: number; quiet: number; already: number; optedOut: number; failed: number; capped: boolean };

/** The daily email job. Each send is claimed in email_sends first, so reruns never double-send. */
export async function runEmailJobs({ now = new Date(), deadline }: { now?: Date; deadline: number }): Promise<EmailRunSummary> {
  const summary: EmailRunSummary = { recapYear: recapYearFor(now), sent: 0, quiet: 0, already: 0, optedOut: 0, failed: 0, capped: false };
  const year = summary.recapYear;
  if (year === null) return summary;

  const db = serviceClient();
  const [users, prefs, sends] = await Promise.all([
    recipients(db),
    db.from("email_prefs").select("user_id,year_recap"),
    db.from("email_sends").select("user_id").eq("kind", "year_recap").eq("period", String(year)),
  ]);
  const off = new Set((prefs.data ?? []).filter((p) => p.year_recap === false).map((p) => p.user_id as string));
  const done = new Set((sends.data ?? []).map((s) => s.user_id as string));

  for (const user of users) {
    if (Date.now() > deadline) break;
    if (summary.sent >= DAILY_SEND_CAP) { summary.capped = true; break; }
    if (off.has(user.id)) { summary.optedOut++; continue; }
    if (done.has(user.id)) { summary.already++; continue; }
    // Claim first; a duplicate key means another run got there.
    const { error: claim } = await db.from("email_sends").insert({ user_id: user.id, kind: "year_recap", period: String(year) });
    if (claim) { summary.already++; continue; }
    try {
      const result = await sendYearRecap(db, user, year);
      if (result === "quiet") {
        // Nothing to celebrate: keep the claim so quiet years aren't re-checked daily.
        await db.from("email_sends").update({ provider_id: "skipped:quiet" }).eq("user_id", user.id).eq("kind", "year_recap").eq("period", String(year));
        summary.quiet++;
      } else summary.sent++;
    } catch (err) {
      await db.from("email_sends").delete().eq("user_id", user.id).eq("kind", "year_recap").eq("period", String(year));
      summary.failed++;
      console.error(JSON.stringify({ event: "year_recap_send_failed", reason: err instanceof Error ? err.message : "unknown" }));
    }
    // Resend allows 2 requests a second.
    await new Promise((r) => setTimeout(r, 600));
  }
  return summary;
}
