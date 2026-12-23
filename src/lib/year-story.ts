import type { BacklogItem, MediaType } from "./types";
import type { DiaryEntry, DiaryWatchSession } from "./diary";

export type StoryItem = Pick<
  BacklogItem,
  "id" | "title" | "cover_url" | "media_type" | "status" | "completed_at" | "rating" | "genres" | "hours_played" | "is_favorite"
>;

/** Things you need to have logged before the year page has a story to tell. */
export const UNLOCK_AT = 10;

export type YearStory = {
  year: number;
  /** Finishes + diary entries + episode sessions; the page unlocks at UNLOCK_AT. */
  activity: number;
  finished: StoryItem[];
  byType: Record<MediaType, number>;
  byMonth: number[];
  busiestMonth: number | null;
  /**
   * Hours played, game by game: this year's diary sessions, or the hours on a
   * game finished this year when that's more (play from before it was logged).
   * Null when neither has any.
   */
  hoursPlayed: number | null;
  /** Where hoursPlayed came from, to say so next to the number. */
  hoursFrom: "logged" | "finished" | "both" | null;
  episodesWatched: number;
  activeDays: number;
  busiestDay: { date: string; count: number } | null;
  averageRating: number | null;
  topRated: StoryItem[];
  topGenres: { genre: string; count: number }[];
  first: StoryItem | null;
  last: StoryItem | null;
};

const utcYear = (iso: string) => new Date(iso).getUTCFullYear();

/**
 * The year as a story: what you finished, when, how much time went in, and
 * what stood out. Completion dates are read in UTC, as in the monthly recap,
 * so the two always agree.
 */
export function buildYearStory(
  year: number,
  items: StoryItem[],
  entries: Pick<DiaryEntry, "item_id" | "logged_on" | "minutes">[],
  sessions: Pick<DiaryWatchSession, "watched_on" | "episodes">[],
): YearStory {
  const inYear = (date: string) => date.startsWith(`${year}-`);
  const yearEntries = entries.filter((e) => inYear(e.logged_on));
  const yearSessions = sessions.filter((s) => inYear(s.watched_on));

  const finished = items
    .filter((i) => i.status === "completed" && i.completed_at && utcYear(i.completed_at) === year)
    .sort((a, b) => a.completed_at!.localeCompare(b.completed_at!));

  const byType: Record<MediaType, number> = { game: 0, movie: 0, series: 0, anime: 0 };
  const byMonth = Array<number>(12).fill(0);
  for (const i of finished) {
    byType[i.media_type]++;
    byMonth[new Date(i.completed_at!).getUTCMonth()]++;
  }
  const most = Math.max(...byMonth);
  const busiestMonth = most > 0 ? byMonth.indexOf(most) : null;

  const loggedHours = new Map<string, number>();
  for (const e of yearEntries) if (e.minutes) loggedHours.set(e.item_id, (loggedHours.get(e.item_id) ?? 0) + e.minutes / 60);
  const gameHours = new Map(loggedHours);
  const fromFinished = new Set<string>();
  for (const i of finished) {
    if (i.media_type !== "game" || (i.hours_played ?? 0) <= (loggedHours.get(i.id) ?? 0)) continue;
    gameHours.set(i.id, i.hours_played!);
    fromFinished.add(i.id);
  }
  const hoursPlayed = Math.round([...gameHours.values()].reduce((n, h) => n + h, 0) * 10) / 10;

  const perDay = new Map<string, number>();
  const bump = (date: string) => perDay.set(date, (perDay.get(date) ?? 0) + 1);
  for (const e of yearEntries) bump(e.logged_on);
  for (const s of yearSessions) bump(s.watched_on);
  for (const i of finished) bump(i.completed_at!.slice(0, 10));
  let busiestDay: YearStory["busiestDay"] = null;
  for (const [date, count] of perDay) {
    // Most events; on a tie, the earlier day.
    if (!busiestDay || count > busiestDay.count || (count === busiestDay.count && date < busiestDay.date)) {
      busiestDay = { date, count };
    }
  }

  const rated = finished.filter((i) => i.rating != null);
  const averageRating = rated.length
    ? Math.round((rated.reduce((n, i) => n + i.rating!, 0) / rated.length) * 10) / 10
    : null;
  const topRated = [...rated]
    .sort((a, b) => b.rating! - a.rating! || Number(b.is_favorite) - Number(a.is_favorite) || b.completed_at!.localeCompare(a.completed_at!))
    .slice(0, 5);

  const genres = new Map<string, number>();
  for (const i of finished) for (const g of i.genres ?? []) genres.set(g, (genres.get(g) ?? 0) + 1);
  const topGenres = [...genres.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 3)
    .map(([genre, count]) => ({ genre, count }));

  return {
    year,
    activity: finished.length + yearEntries.length + yearSessions.length,
    finished,
    byType,
    byMonth,
    busiestMonth,
    hoursPlayed: hoursPlayed > 0 ? hoursPlayed : null,
    hoursFrom: hoursPlayed <= 0 ? null : !fromFinished.size ? "logged" : fromFinished.size < gameHours.size ? "both" : "finished",
    episodesWatched: yearSessions.reduce((n, s) => n + s.episodes.length, 0),
    activeDays: perDay.size,
    busiestDay,
    averageRating,
    topRated,
    topGenres,
    first: finished[0] ?? null,
    last: finished.length > 1 ? finished[finished.length - 1] : null,
  };
}

/** Years worth offering in the picker: any with a finish, plus the current one. */
export function storyYears(items: Pick<StoryItem, "status" | "completed_at">[], now = new Date()): number[] {
  const years = new Set<number>([now.getUTCFullYear()]);
  for (const i of items) if (i.status === "completed" && i.completed_at) years.add(utcYear(i.completed_at));
  return [...years].sort((a, b) => b - a);
}
