import type { WatchEpisode } from "./watch-history";

export type RatingKind = "episode" | "season";

/** A row of public.episode_ratings. */
export type EpisodeRating = {
  item_id: string;
  kind: RatingKind;
  key: number;
  rating: number | null;
  note: string | null;
};

export type RatingMap = Map<string, EpisodeRating>;

export const ratingId = (kind: RatingKind, key: number) => `${kind}:${key}`;

export function toRatingMap(rows: EpisodeRating[]): RatingMap {
  return new Map(rows.map((r) => [ratingId(r.kind, r.key), r]));
}

export type EpisodeGroup = {
  /** Stable id for the group: "s2", or "1-25" for a block of a long show. */
  id: string;
  label: string;
  /** Set for real seasons, which can be rated as a whole. */
  season: number | null;
  episodes: WatchEpisode[];
  /** Average of this group's rated episodes, or null when none are rated. */
  average: number | null;
  rated: number;
};

/** Long shows without season data are split into blocks this size. */
export const BLOCK = 25;

function average(values: number[]): number | null {
  if (!values.length) return null;
  return Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10;
}

/**
 * The episodes you've watched (ordinal ≤ progress), grouped for rating:
 * by season when the catalogue has seasons, otherwise in blocks of 25.
 * Newest group first, so the episode you just watched is on top.
 */
export function groupWatchedEpisodes(
  progress: number,
  catalogue: WatchEpisode[] | null,
  ratings: RatingMap,
): EpisodeGroup[] {
  const byOrdinal = new Map((catalogue ?? []).map((e) => [e.ordinal, e]));
  const watched: WatchEpisode[] = Array.from({ length: Math.max(0, progress) }, (_, i) => {
    const ordinal = i + 1;
    return byOrdinal.get(ordinal) ?? { ordinal, season: null, number: ordinal, title: null };
  });
  const scoreOf = (e: WatchEpisode) => ratings.get(ratingId("episode", e.ordinal))?.rating ?? null;
  const finish = (id: string, label: string, season: number | null, episodes: WatchEpisode[]): EpisodeGroup => {
    const scores = episodes.map(scoreOf).filter((v): v is number => v != null);
    return { id, label, season, episodes, average: average(scores), rated: scores.length };
  };

  const hasSeasons = watched.length > 0 && watched.every((e) => e.season != null);
  const groups: EpisodeGroup[] = [];
  if (hasSeasons) {
    const bySeason = new Map<number, WatchEpisode[]>();
    for (const e of watched) {
      const list = bySeason.get(e.season!) ?? [];
      list.push(e);
      bySeason.set(e.season!, list);
    }
    for (const [season, episodes] of bySeason) groups.push(finish(`s${season}`, `Season ${season}`, season, episodes));
  } else if (watched.length <= BLOCK) {
    if (watched.length) groups.push(finish(`1-${watched.length}`, "Episodes", null, watched));
  } else {
    for (let start = 0; start < watched.length; start += BLOCK) {
      const episodes = watched.slice(start, start + BLOCK);
      const from = episodes[0].ordinal, to = episodes.at(-1)!.ordinal;
      groups.push(finish(`${from}-${to}`, `Episodes ${from}–${to}`, null, episodes));
    }
  }
  return groups.reverse();
}

/** The headline for the section: how much is rated, the average, and the favourite. */
export function ratingSummary(
  ratings: RatingMap,
  catalogue: WatchEpisode[] | null,
): { rated: number; average: number | null; best: WatchEpisode | null; bestRating: number | null } {
  const episodes = [...ratings.values()].filter((r) => r.kind === "episode" && r.rating != null);
  if (!episodes.length) return { rated: 0, average: null, best: null, bestRating: null };
  // Highest rating wins; on a tie, the earliest episode.
  const top = episodes.reduce((a, b) => (b.rating! > a.rating! || (b.rating === a.rating && b.key < a.key) ? b : a));
  const best = catalogue?.find((e) => e.ordinal === top.key) ?? { ordinal: top.key, season: null, number: top.key, title: null };
  return { rated: episodes.length, average: average(episodes.map((r) => r.rating!)), best, bestRating: top.rating };
}
