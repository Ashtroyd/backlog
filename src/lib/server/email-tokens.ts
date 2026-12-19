import { createHmac, timingSafeEqual } from "node:crypto";

/** Email kinds a link can unsubscribe from. Matches email_prefs columns. */
export type EmailKind = "year_recap" | "weekly_digest";
const KINDS: readonly EmailKind[] = ["year_recap", "weekly_digest"];

const b64 = (s: string | Buffer) => Buffer.from(s).toString("base64url");
const sign = (payload: string, secret: string) => createHmac("sha256", secret).update(`unsubscribe:${payload}`).digest().subarray(0, 18);

/**
 * A one-click unsubscribe token: `<user>.<kind>.<mac>`. It never expires, so
 * links in old emails keep working; rotating the secret invalidates them all.
 */
export function unsubscribeToken(userId: string, kind: EmailKind, secret: string): string {
  const payload = `${userId}.${kind}`;
  return `${b64(payload)}.${b64(sign(payload, secret))}`;
}

export function readUnsubscribeToken(token: string, secret: string): { userId: string; kind: EmailKind } | null {
  const [p, mac] = token.split(".");
  if (!p || !mac || !secret) return null;
  const payload = Buffer.from(p, "base64url").toString("utf8");
  const given = Buffer.from(mac, "base64url");
  const expected = sign(payload, secret);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  const [userId, kind] = payload.split(".");
  if (!/^[0-9a-f-]{36}$/i.test(userId ?? "") || !KINDS.includes(kind as EmailKind)) return null;
  return { userId, kind: kind as EmailKind };
}
