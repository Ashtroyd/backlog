import type { BacklogItem, MediaType } from "./types";

/** What the Log sheet sends; becomes one diary entry via log_diary_entry. */
export type DiaryInput = {
  requestId: string;
  loggedOn: string;
  minutes: number | null;
  rating: number | null;
  note: string | null;
  rewatch: boolean;
  finished: boolean;
};

/** A row of public.diary_entries. */
export type DiaryEntry = {
  id: string;
  item_id: string;
  logged_on: string;
  minutes: number | null;
  rating: number | null;
  note: string | null;
  is_rewatch: boolean;
  finished: boolean;
  created_at: string;
};

/** The slice of an episode watch session the diary needs. */
export type DiaryWatchSession = {
  id: string;
  item_id: string;
  watched_on: string;
  episodes: unknown[];
  is_rewatch: boolean;
  created_at: string;
};

export type DiaryItem = Pick<BacklogItem, "id" | "title" | "cover_url" | "media_type" | "status" | "completed_at">;

export type DiaryEventKind = "watched" | "rewatched" | "played" | "replayed" | "finished" | "episodes";

export type DiaryEvent = {
  key: string;
  kind: DiaryEventKind;
  item: DiaryItem;
  /** Short detail line: "1 h 30 min", "3 episodes", "Rewatch"… */
  detail: string | null;
  rating: number | null;
  note: string | null;
  /** Only diary entries can be deleted from the diary. */
  entryId: string | null;
  sortKey: string;
};

export type DiaryDay = { date: string; events: DiaryEvent[] };

/** "2026-12" → first and last ISO dates of that month. */
export function monthRange(month: string): { first: string; last: string; days: number } {
  const [y, m] = month.split("-").map(Number);
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const pad = (n: number) => String(n).padStart(2, "0");
  return { first: `${y}-${pad(m)}-01`, last: `${y}-${pad(m)}-${pad(days)}`, days };
}

/** The month before or after, as "YYYY-MM". */
export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function formatMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** Whether a title's diary moment reads as "played" rather than "watched". */
function isGame(type: MediaType): boolean {
  return type === "game";
}

/**
 * Everything that happened in a month, grouped by day: Log sheet entries,
 * episode watch sessions, and completions that have no "finished" entry of
 * their own (older titles, or ones finished from the status menu). Days come
 * back newest first; titles no longer in the library are skipped.
 */
export function buildDiaryMonth(
  month: string,
  entries: DiaryEntry[],
  sessions: DiaryWatchSession[],
  items: DiaryItem[],
): DiaryDay[] {
  const { first, last } = monthRange(month);
  const inMonth = (d: string) => d >= first && d <= last;
  const byId = new Map(items.map((i) => [i.id, i]));
  const days = new Map<string, DiaryEvent[]>();
  const add = (date: string, e: DiaryEvent) => {
    if (!inMonth(date)) return;
    const list = days.get(date) ?? [];
    list.push(e);
    days.set(date, list);
  };
  const finishedOn = new Set<string>();

  for (const e of entries) {
    const item = byId.get(e.item_id);
    if (!item) continue;
    const kind: DiaryEventKind = e.finished && !e.is_rewatch
      ? "finished"
      : e.is_rewatch
        ? isGame(item.media_type) ? "replayed" : "rewatched"
        : isGame(item.media_type) ? "played" : "watched";
    if (e.finished && !e.is_rewatch) finishedOn.add(`${item.id}:${e.logged_on}`);
    const parts: string[] = [];
    if (e.minutes) parts.push(formatMinutes(e.minutes));
    add(e.logged_on, {
      key: `entry:${e.id}`, kind, item, detail: parts.join(" · ") || null,
      rating: e.rating, note: e.note, entryId: e.id, sortKey: e.created_at,
    });
  }

  for (const s of sessions) {
    const item = byId.get(s.item_id);
    if (!item) continue;
    const n = s.episodes.length;
    add(s.watched_on, {
      key: `watch:${s.id}`, kind: "episodes", item,
      detail: `${n} episode${n === 1 ? "" : "s"}${s.is_rewatch ? " · Rewatch" : ""}`,
      rating: null, note: null, entryId: null, sortKey: s.created_at,
    });
  }

  for (const item of items) {
    if (item.status !== "completed" || !item.completed_at) continue;
    const date = item.completed_at.slice(0, 10);
    if (finishedOn.has(`${item.id}:${date}`)) continue;
    add(date, {
      key: `done:${item.id}`, kind: "finished", item, detail: null,
      rating: null, note: null, entryId: null, sortKey: item.completed_at,
    });
  }

  return [...days.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([date, events]) => ({
      date,
      events: events.sort((a, b) => b.sortKey.localeCompare(a.sortKey)),
    }));
}

export const DIARY_VERB: Record<DiaryEventKind, string> = {
  watched: "Watched",
  rewatched: "Rewatched",
  replayed: "Replayed",
  played: "Played",
  finished: "Finished",
  episodes: "Watched",
};
