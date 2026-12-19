import { clientForRequest } from "@/lib/server/steam";
import { mailConfigured } from "@/lib/server/mail";
import { sendYearRecap, serviceClient } from "@/lib/server/email-run";

export const maxDuration = 60;

/**
 * POST /api/email/test: send the signed-in user a preview of their year
 * recap (this year so far), to their own address. Once an hour at most.
 */
export async function POST(request: Request) {
  if (!mailConfigured()) return Response.json({ error: "not_configured", message: "Email isn't set up on this server yet." }, { status: 501 });
  const caller = await clientForRequest(request);
  if (!caller) return Response.json({ error: "unauthorized" }, { status: 401 });
  const db = serviceClient();
  const { data: user } = await db.auth.admin.getUserById(caller.userId);
  const email = user.user?.email;
  if (!email || !user.user?.email_confirmed_at) return Response.json({ error: "no_email", message: "Your account has no confirmed email address." }, { status: 400 });

  const period = new Date().toISOString().slice(0, 13); // one per hour
  const { error: claim } = await db.from("email_sends").insert({ user_id: caller.userId, kind: "test", period });
  if (claim) return Response.json({ error: "too_soon", message: "A test email was sent in the last hour. Check your inbox and spam folder." }, { status: 429 });
  try {
    const { data: profile } = await db.from("profiles").select("display_name").eq("id", caller.userId).maybeSingle();
    await sendYearRecap(db, { id: caller.userId, email, name: profile?.display_name ?? null }, new Date().getUTCFullYear(), true);
    return Response.json({ sent: true, message: `Sent a preview to ${email}.` }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    await db.from("email_sends").delete().eq("user_id", caller.userId).eq("kind", "test").eq("period", period);
    console.error(JSON.stringify({ event: "test_email_failed", reason: err instanceof Error ? err.message : "unknown" }));
    return Response.json({ error: "send_failed", message: "The email service didn't accept it. Try again later." }, { status: 502 });
  }
}
