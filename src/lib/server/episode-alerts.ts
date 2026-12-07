import { createClient } from "@supabase/supabase-js";
import webpush from "web-push";
import { buildPayload, decideAlert, supportedEpisodeId, type AlertItem, type AlertState } from "../episode-alerts";
import { fetchEpisodeAvailability } from "./episode-sources";

type Subscription = { user_id: string; endpoint: string; p256dh: string; auth: string };
type Row = AlertItem & { external_id: string };
export type AlertRunSummary = { subscribers: number; titles: number; checked: number; failed: number; notified: number; sent: number; expired: number; outOfTime: boolean };

const REQUIRED_ENV = ["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "NEXT_PUBLIC_VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "VAPID_SUBJECT"] as const;
export const missingAlertEnv = () => REQUIRED_ENV.filter((name) => !process.env[name]);

const chunks = <T,>(list: T[], size = 100) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, i * size + size));

export async function runEpisodeAlerts({ deadline, now = Date.now }: { deadline: number; now?: () => number }): Promise<AlertRunSummary> {
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  webpush.setVapidDetails(process.env.VAPID_SUBJECT!, process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
  const summary: AlertRunSummary = { subscribers: 0, titles: 0, checked: 0, failed: 0, notified: 0, sent: 0, expired: 0, outOfTime: false };

  const { data: subs, error: subError } = await db.from("push_subscriptions").select("user_id, endpoint, p256dh, auth");
  if (subError) throw new Error("push_subscriptions_unavailable");
  const userIds = [...new Set((subs as Subscription[]).map((sub) => sub.user_id))];
  summary.subscribers = userIds.length;
  if (!userIds.length) return summary;

  // Titles in Continue (Watching) for people with at least one subscribed device.
  const items: Row[] = [];
  for (const ids of chunks(userIds)) {
    const { data, error } = await db.from("items").select("id, user_id, title, media_type, external_id, progress")
      .eq("status", "in_progress").in("media_type", ["series", "anime"]).in("user_id", ids);
    if (error) throw new Error("items_unavailable");
    items.push(...(data as Row[]).filter((row) => supportedEpisodeId(row.media_type, row.external_id)));
  }
  const states = new Map<string, AlertState>();
  for (const ids of chunks(items.map((item) => item.id))) {
    const { data, error } = await db.from("episode_alert_state").select("item_id, aired, checked_at").in("item_id", ids);
    if (error) throw new Error("alert_state_unavailable");
    for (const row of data as (AlertState & { item_id: string })[]) states.set(row.item_id, row);
  }

  // One source lookup per title, however many people follow it. Titles never
  // checked, or checked longest ago, go first in case the run runs out of time.
  const groups = new Map<string, Row[]>();
  for (const item of items) {
    const key = `${item.media_type}:${item.external_id}`;
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  const lastChecked = (rows: Row[]) => Math.min(...rows.map((row) => states.has(row.id) ? Date.parse(states.get(row.id)!.checked_at) : 0));
  const ordered = [...groups.values()].sort((a, b) => lastChecked(a) - lastChecked(b));
  summary.titles = ordered.length;

  const updates: { item_id: string; user_id: string; aired: number; checked_at: string }[] = [];
  const alerts = new Map<string, { item: AlertItem; aired: number }[]>();
  for (const rows of ordered) {
    if (now() > deadline) { summary.outOfTime = true; break; }
    const { media_type: type, external_id: id } = rows[0];
    try {
      const { availability } = await fetchEpisodeAvailability(type, id);
      summary.checked++;
      if (availability) {
        const checkedAt = new Date(now()).toISOString();
        for (const row of rows) {
          const decision = decideAlert(row, availability.aired, states.get(row.id), now());
          updates.push({ item_id: row.id, user_id: row.user_id, aired: availability.aired, checked_at: checkedAt });
          if (decision.notify) alerts.set(row.user_id, [...(alerts.get(row.user_id) ?? []), { item: row, aired: availability.aired }]);
        }
      }
    } catch { summary.failed++; }
    // Jikan allows about one request a second from us; stay under it.
    if (type === "anime") await new Promise((resolve) => setTimeout(resolve, 1100));
  }

  for (const rows of chunks(updates)) {
    const { error } = await db.from("episode_alert_state").upsert(rows, { onConflict: "item_id" });
    if (error) throw new Error("alert_state_write_failed");
  }

  const expired: string[] = [];
  for (const [userId, list] of alerts) {
    const payload = buildPayload(list);
    if (!payload) continue;
    summary.notified++;
    for (const sub of (subs as Subscription[]).filter((row) => row.user_id === userId)) {
      try {
        await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          JSON.stringify(payload), { TTL: 24 * 3600, urgency: "normal", topic: payload.tag.slice(0, 32) });
        summary.sent++;
      } catch (error) {
        // 404/410: the browser dropped this subscription; stop sending to it.
        const status = (error as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) expired.push(sub.endpoint);
        else console.warn(JSON.stringify({ event: "episode_push_failed", status: status ?? null }));
      }
    }
  }
  for (const endpoints of chunks(expired)) await db.from("push_subscriptions").delete().in("endpoint", endpoints);
  summary.expired = expired.length;
  return summary;
}
