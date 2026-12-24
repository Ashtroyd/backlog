import type { EpisodeAvailability } from "./episode-data";
import type { BacklogItem } from "./types";

/**
 * Where an in-progress title belongs on the homescreen:
 * - "continue": something to play or watch right now (the default whenever
 *   we can't tell, so nothing disappears while episode data loads);
 * - "waiting": caught up with every aired episode, more to come;
 * - "ended": caught up and the show is over — only "mark completed" is left.
 */
export type UpNextShelf = "continue" | "waiting" | "ended";

type Classifiable = Pick<BacklogItem, "media_type" | "progress" | "meta">;

export function classifyUpNext(
  item: Classifiable,
  availability: EpisodeAvailability | null | undefined,
): UpNextShelf {
  if (item.media_type !== "series" && item.media_type !== "anime") return "continue";
  if (!availability) return "continue";
  const watched = item.progress ?? 0;
  if (watched < availability.aired) return "continue";
  if (availability.nextAirAt) return "waiting";
  if (availability.ended) return "ended";
  // Anime sources don't report a status; a known episode count that has
  // fully aired with nothing scheduled is as good as "Finished Airing".
  const total = item.meta?.episodes;
  if (
    item.media_type === "anime" &&
    total != null &&
    total > 0 &&
    availability.aired >= total
  ) {
    return "ended";
  }
  // Between seasons: caught up, no date announced yet.
  return "waiting";
}

function startOfLocalDay(time: number) {
  const d = new Date(time);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/**
 * Anime sources only know the day (Jikan stamps midnight UTC, our Kitsu
 * reader the end of that UTC day). Treat those as a calendar date rather
 * than a moment, so they don't show a fake time or shift a day by time zone.
 */
function parseAir(at: string): { day: number; time: Date | null } | null {
  const ms = Date.parse(at);
  if (!Number.isFinite(ms)) return null;
  const d = new Date(ms);
  const hms = d.toISOString().slice(11, 23);
  if (hms === "00:00:00.000" || hms === "23:59:59.999") {
    return { day: new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()).getTime(), time: null };
  }
  return { day: startOfLocalDay(ms), time: d };
}

/** Whole local calendar days from `now` until `at` (0 = today). */
export function daysUntil(at: string, now = Date.now()): number | null {
  const air = parseAir(at);
  if (!air) return null;
  return Math.round((air.day - startOfLocalDay(now)) / 86_400_000);
}

/**
 * Short, glanceable air date for the next episode, in the viewer's time zone:
 * "Today, 9:00 PM" (or just "Today" when only the date is known),
 * "Tomorrow", "Friday", then "Jan 4". Null if unknown.
 */
export function formatNextAir(at: string | null, now = Date.now()): string | null {
  if (!at) return null;
  const air = parseAir(at);
  const days = daysUntil(at, now);
  if (!air || days == null) return null;
  const date = new Date(air.day);
  if (days <= 0) {
    return air.time
      ? `Today, ${air.time.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`
      : "Today";
  }
  if (days === 1) return "Tomorrow";
  if (days < 7) return date.toLocaleDateString(undefined, { weekday: "long" });
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    ...(new Date(now).getFullYear() !== date.getFullYear() ? { year: "numeric" } : {}),
  });
}

/** Splits in-progress titles into the three shelves, keeping their order. */
export function splitUpNext<T extends Classifiable & { id: string }>(
  items: T[],
  availability: Record<string, EpisodeAvailability | null | undefined>,
): Record<UpNextShelf, T[]> {
  const out: Record<UpNextShelf, T[]> = { continue: [], waiting: [], ended: [] };
  const waitingAt = new Map<string, number>();
  for (const item of items) {
    const a = availability[item.id];
    const shelf = classifyUpNext(item, a);
    out[shelf].push(item);
    if (shelf === "waiting") {
      const t = a?.nextAirAt ? Date.parse(a.nextAirAt) : NaN;
      waitingAt.set(item.id, Number.isFinite(t) ? t : Number.POSITIVE_INFINITY);
    }
  }
  // Soonest episode first; undated (between seasons) last, in their old order.
  out.waiting = out.waiting
    .map((item, i) => ({ item, i }))
    .sort((a, b) => waitingAt.get(a.item.id)! - waitingAt.get(b.item.id)! || a.i - b.i)
    .map(({ item }) => item);
  return out;
}
