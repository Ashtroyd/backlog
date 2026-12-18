import type { BacklogItem, MediaType } from "./types";

export type WallScope = "all" | MediaType;
export type WallSort = "recent" | "rating";

type WallItem = Pick<
  BacklogItem,
  "id" | "media_type" | "status" | "rating" | "completed_at" | "updated_at" | "title"
>;

const when = (i: WallItem) => i.completed_at ?? i.updated_at ?? "";

/**
 * The finished titles a profile's poster wall shows: newest finish first, or
 * highest rated first (unrated last, ties by newest finish).
 */
export function wallItems<T extends WallItem>(
  items: T[],
  scope: WallScope,
  sort: WallSort,
): T[] {
  const done = items.filter(
    (i) => i.status === "completed" && (scope === "all" || i.media_type === scope),
  );
  return done.sort((a, b) => {
    if (sort === "rating") {
      const r = (b.rating ?? -1) - (a.rating ?? -1);
      if (r !== 0) return r;
    }
    return when(b).localeCompare(when(a)) || a.title.localeCompare(b.title);
  });
}

/** Finished-title counts per media type, for the wall's filter chips. */
export function wallCounts(items: WallItem[]): Record<MediaType, number> {
  const c: Record<MediaType, number> = { game: 0, movie: 0, series: 0, anime: 0 };
  for (const i of items) if (i.status === "completed") c[i.media_type] += 1;
  return c;
}

/** How many posters to show before "Show all": four full rows at 8 across. */
export const WALL_PAGE = 32;
