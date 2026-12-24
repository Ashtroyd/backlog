/** Pure rules for background new-episode alerts (no I/O, unit-tested). */

export type AlertItem = { id: string; user_id: string; title: string; media_type: "series" | "anime"; progress: number | null };
export type AlertState = { aired: number; checked_at: string };
export type PushPayload = { title: string; body: string; url: string; tag: string };

/** A baseline older than this is reset instead of compared, so a title that
 *  left Continue for months doesn't announce everything aired meanwhile. */
export const STALE_BASELINE_MS = 7 * 24 * 3_600_000;

export function decideAlert(item: AlertItem, aired: number, previous: AlertState | undefined, now = Date.now()) {
  const fresh = !!previous && now - Date.parse(previous.checked_at) < STALE_BASELINE_MS;
  return { notify: fresh && aired > previous!.aired && aired > (item.progress ?? 0), aired };
}

const itemUrl = (item: AlertItem) => `/${item.media_type}?item=${item.id}`;

/** One push per user per run: a single title, or a digest of several. */
export function buildPayload(alerts: { item: AlertItem; aired: number }[]): PushPayload | null {
  if (!alerts.length) return null;
  if (alerts.length === 1) {
    const { item, aired } = alerts[0];
    const unwatched = aired - (item.progress ?? 0);
    return { title: "New episode available", body: `${item.title}: ${unwatched} ${unwatched === 1 ? "episode" : "episodes"} to watch`,
      url: itemUrl(item), tag: `episode-${item.id}` };
  }
  const names = alerts.slice(0, 3).map((alert) => alert.item.title);
  const rest = alerts.length - names.length;
  return { title: `New episodes for ${alerts.length} shows`, body: names.join(", ") + (rest ? ` and ${rest} more` : ""),
    url: "/", tag: "episode-digest" };
}

export const supportedEpisodeId = (type: string, id: string) =>
  type === "anime" ? /^(?:kitsu:)?\d{1,9}$/.test(id) : type === "series" && /^\d{1,9}$/.test(id);
