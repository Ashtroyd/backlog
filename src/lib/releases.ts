import type { BacklogItem, MediaType } from "./types";

/** Something from the library coming out: an episode, a film or a game. */
export type Release = {
  type: MediaType;
  externalId: string;
  /** Exact moment (ISO) when the source knows the time; shown in local time. */
  at: string | null;
  /** Calendar day (YYYY-MM-DD) when only the day is known; never time-shifted. */
  date: string | null;
  /** "March 2027", "Q1 2027"… when there's no exact day yet. */
  vague: string | null;
  /** Sortable start of a vague date (YYYY-MM-DD), or null for "no idea". */
  vagueFrom: string | null;
  season: number | null;
  episode: number | null;
  premiere: boolean;
  finale: boolean;
  /** Set when the date is for one country only. */
  region: "UK" | "US" | null;
};

export type ReleaseItem = Pick<
  BacklogItem,
  "id" | "media_type" | "external_id" | "title" | "cover_url" | "status" | "release_year"
>;

export const releaseKey = (r: { type: MediaType; externalId: string }) => `${r.type}:${r.externalId}`;

/** How many titles /api/releases takes at once; games and series cost one lookup each. */
export const RELEASE_BATCH: Record<MediaType, number> = { game: 10, series: 10, movie: 50, anime: 50 };

export function validReleaseId(type: MediaType, id: string): boolean {
  switch (type) {
    case "series":
      return /^\d{1,9}$/.test(id);
    case "anime":
      return /^(?:kitsu:)?\d{1,9}$/.test(id);
    case "movie":
      return /^tt\d{5,12}$/.test(id);
    case "game":
      return /^(?:\d{1,9}|tt\d{5,12})$/.test(id);
  }
}

/**
 * Which library titles can still have something coming out. Finished series
 * stay in, so a surprise new season shows up; games and films only while
 * they're planned and not clearly old.
 */
export function canHaveRelease(item: ReleaseItem, thisYear: number): boolean {
  if (!validReleaseId(item.media_type, item.external_id)) return false;
  if (item.status === "dropped") return false;
  if (item.media_type === "series") return true;
  if (item.media_type === "anime") return item.status !== "completed";
  if (item.status !== "backlog") return false;
  // Last year's films can still reach cinemas here this year.
  return item.release_year == null || item.release_year >= thisYear - 1;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** The viewer's calendar day for a moment, as YYYY-MM-DD. */
export function localDay(time: number | Date): string {
  const d = new Date(time);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** The day a release belongs to for this viewer; null while it's vague. */
export function releaseDay(r: Release): string | null {
  if (r.at) {
    const ms = Date.parse(r.at);
    return Number.isFinite(ms) ? localDay(ms) : null;
  }
  return r.date;
}

export type CalendarEvent = {
  key: string;
  item: ReleaseItem;
  day: string;
  /** Null when only the day is known. */
  at: string | null;
  /** "S2 E5", "S2 E1–8", "Episode 12", "Out" … */
  detail: string;
  premiere: boolean;
  finale: boolean;
  region: Release["region"];
};

export type CalendarDay = { date: string; events: CalendarEvent[] };
export type VagueEvent = { key: string; item: ReleaseItem; label: string; from: string | null };

function describe(group: Release[], type: MediaType): string {
  const first = group[0];
  if (type === "game" || type === "movie") return "Out";
  const numbers = group.map((r) => r.episode).filter((n): n is number => n != null);
  const low = Math.min(...numbers);
  const high = Math.max(...numbers);
  const range = low === high ? `${low}` : `${low}–${high}`;
  if (!numbers.length) return first.season ? `Season ${first.season}` : "New episode";
  if (first.season != null) return `S${first.season} E${range}`;
  return low === high ? `Episode ${range}` : `Episodes ${range}`;
}

/**
 * Turns releases into days, in the viewer's time zone. A whole season dropped
 * on one day becomes a single entry instead of a wall of rows.
 */
export function buildCalendar(
  releases: Release[],
  items: ReleaseItem[],
): { days: CalendarDay[]; vague: VagueEvent[] } {
  const byKey = new Map(items.map((i) => [releaseKey({ type: i.media_type, externalId: i.external_id }), i]));
  const groups = new Map<string, { item: ReleaseItem; day: string; list: Release[] }>();
  const vague = new Map<string, VagueEvent>();
  for (const r of releases) {
    const item = byKey.get(releaseKey(r));
    if (!item) continue;
    const day = releaseDay(r);
    if (!day) {
      if (r.vague && !vague.has(item.id)) {
        vague.set(item.id, { key: item.id, item, label: r.vague, from: r.vagueFrom });
      }
      continue;
    }
    const key = `${day}:${item.id}:${r.season ?? ""}`;
    const group = groups.get(key);
    if (group) group.list.push(r);
    else groups.set(key, { item, day, list: [r] });
  }

  const days = new Map<string, CalendarEvent[]>();
  for (const [key, { item, day, list }] of groups) {
    const at = list.map((r) => r.at).filter((a): a is string => !!a).sort((a, b) => Date.parse(a) - Date.parse(b))[0] ?? null;
    const event: CalendarEvent = {
      key, item, day, at,
      detail: describe(list, item.media_type),
      premiere: list.some((r) => r.premiere),
      finale: list.some((r) => r.finale),
      region: list[0].region,
    };
    days.set(day, [...(days.get(day) ?? []), event]);
  }
  return {
    days: [...days]
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([date, events]) => ({
        date,
        // Timed first, in order; day-only ones after, by title.
        events: events.sort((a, b) =>
          (a.at ? Date.parse(a.at) : Infinity) - (b.at ? Date.parse(b.at) : Infinity) ||
          a.item.title.localeCompare(b.item.title)),
      })),
    vague: [...vague.values()].sort((a, b) =>
      (a.from ?? "9999").localeCompare(b.from ?? "9999") || a.item.title.localeCompare(b.item.title)),
  };
}

/** YYYY-MM-DD plus n days. */
export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** A YYYY-MM-DD day in the reader's own style: "Wednesday 23 December" or "Wednesday, December 23". */
export function dayName(date: string, withYear = false): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, {
    weekday: "long", day: "numeric", month: "long", timeZone: "UTC",
    ...(withYear ? { year: "numeric" } : {}),
  });
}

/** "Today", "Tomorrow", else the day's name (with the year when it differs). */
export function dayHeading(date: string, today: string): string {
  if (date === today) return "Today";
  if (date === addDays(today, 1)) return "Tomorrow";
  return dayName(date, date.slice(0, 4) !== today.slice(0, 4));
}
