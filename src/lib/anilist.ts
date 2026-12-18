import type { ItemStatus } from "./types";

/** One anime from a user's AniList list, ready for the import preview. */
export type AniListImportAnime = {
  /** MyAnimeList id (Backlog's anime id space); null when AniList has no MAL link. */
  externalId: string | null;
  anilistId: string;
  title: string;
  coverUrl: string | null;
  year: number | null;
  episodes: number | null;
  progress: number;
  status: ItemStatus;
  /** 0.5–5 stars, or null when unscored. */
  rating: number | null;
  startedAt: string | null;
  completedAt: string | null;
};

type FuzzyDate = { year?: number | null; month?: number | null; day?: number | null } | null;

export type AniListEntry = {
  status: string;
  progress?: number | null;
  /** Requested as POINT_10_DECIMAL, 0 = unscored. */
  score?: number | null;
  startedAt?: FuzzyDate;
  completedAt?: FuzzyDate;
  media: {
    id: number;
    idMal?: number | null;
    title?: { english?: string | null; romaji?: string | null } | null;
    coverImage?: { large?: string | null } | null;
    episodes?: number | null;
    seasonYear?: number | null;
  };
};

export const ANILIST_QUERY = `query ($name: String) {
  MediaListCollection(userName: $name, type: ANIME) {
    lists {
      entries {
        status
        progress
        score(format: POINT_10_DECIMAL)
        startedAt { year month day }
        completedAt { year month day }
        media { id idMal title { english romaji } coverImage { large } episodes seasonYear }
      }
    }
  }
}`;

const STATUS: Record<string, ItemStatus> = {
  CURRENT: "in_progress",
  REPEATING: "in_progress",
  COMPLETED: "completed",
  PAUSED: "on_hold",
  DROPPED: "dropped",
  PLANNING: "backlog",
};

function fuzzyDate(d: FuzzyDate | undefined): string | null {
  if (!d?.year || !d.month || !d.day) return null;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.year}-${pad(d.month)}-${pad(d.day)}`;
}

export function mapAniListEntry(e: AniListEntry): AniListImportAnime {
  const m = e.media;
  const score = typeof e.score === "number" && e.score > 0 ? e.score : null;
  return {
    externalId: m.idMal ? String(m.idMal) : null,
    anilistId: String(m.id),
    title: m.title?.english?.trim() || m.title?.romaji?.trim() || "Untitled",
    coverUrl: m.coverImage?.large ?? null,
    year: m.seasonYear ?? null,
    episodes: typeof m.episodes === "number" && m.episodes > 0 ? m.episodes : null,
    progress: e.progress ?? 0,
    status: STATUS[e.status] ?? "backlog",
    rating: score == null ? null : Math.min(5, Math.max(0.5, Math.round(score) / 2)),
    startedAt: fuzzyDate(e.startedAt),
    completedAt: fuzzyDate(e.completedAt),
  };
}
