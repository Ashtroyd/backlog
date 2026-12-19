/**
 * Sending mail through Resend's HTTP API (no SDK). Email stays switched off
 * until RESEND_API_KEY and MAIL_FROM are set, so the code can ship before the
 * sending domain is verified.
 */
export type Mail = {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** One-click unsubscribe URL (RFC 8058); adds List-Unsubscribe headers. */
  unsubscribeUrl?: string;
  /** Resend drops a repeat with the same key for 24 hours. */
  idempotencyKey?: string;
};

export const MAIL_ENV = ["RESEND_API_KEY", "MAIL_FROM", "SUPABASE_SERVICE_ROLE_KEY"] as const;
export const missingMailEnv = () => MAIL_ENV.filter((name) => !process.env[name]);
export const mailConfigured = () => missingMailEnv().length === 0;

/** Signs unsubscribe links. A dedicated secret is best; CRON_SECRET works as a fallback. */
export const emailSigningSecret = () => process.env.EMAIL_SIGNING_SECRET || process.env.CRON_SECRET || "";

export const siteUrl = () => (process.env.SITE_URL || "https://backlog-liart.vercel.app").replace(/\/$/, "");

export async function sendMail(mail: Mail): Promise<{ id: string }> {
  const headers: Record<string, string> = {};
  if (mail.unsubscribeUrl) {
    headers["List-Unsubscribe"] = `<${mail.unsubscribeUrl}>`;
    headers["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click";
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
      ...(mail.idempotencyKey ? { "Idempotency-Key": mail.idempotencyKey } : {}),
    },
    body: JSON.stringify({ from: process.env.MAIL_FROM, to: [mail.to], subject: mail.subject, html: mail.html, text: mail.text, headers }),
    signal: AbortSignal.timeout(15000),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok || !body?.id) throw new Error(`resend_${res.status}:${body?.name ?? body?.message ?? "unknown"}`);
  return { id: body.id };
}
