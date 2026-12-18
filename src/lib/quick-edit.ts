import type { BacklogItem } from "./types";
import type { UpdatePatch } from "./backlog-store";

/**
 * The patch that puts back whatever `patch` is about to change, read off the
 * item as it is right now. Undo toasts send this. A status change also
 * restores completed_at, so undoing "Mark Completed" on a title finished last
 * year doesn't stamp it with today's date.
 */
export function undoPatchFor(item: BacklogItem, patch: UpdatePatch): UpdatePatch {
  const undo: UpdatePatch = {};
  if (patch.status !== undefined) {
    undo.status = item.status;
    undo.completed_at = item.completed_at;
  }
  if (patch.started_at !== undefined) undo.started_at = item.started_at;
  if (patch.progress !== undefined) undo.progress = item.progress;
  if (patch.rating !== undefined) undo.rating = item.rating;
  if (patch.is_favorite !== undefined) undo.is_favorite = item.is_favorite;
  if (patch.pinned_at !== undefined) undo.pinned_at = item.pinned_at;
  if (patch.hours_played !== undefined) undo.hours_played = item.hours_played;
  return undo;
}

/** Episodes left to log with +1, or null when the title isn't episodic or is caught up. */
export function nextEpisode(item: BacklogItem): number | null {
  if (item.media_type !== "series" && item.media_type !== "anime") return null;
  if (item.status !== "in_progress") return null;
  const watched = item.progress ?? 0;
  const total = item.meta?.episodes;
  if (total != null && watched >= total) return null;
  return watched + 1;
}

/**
 * The detail that helps decide what to start next, per media type: the
 * platform for a game, the episode count for a series or anime. Movies have
 * nothing extra stored, so they keep the year alone.
 */
export function waitingDetail(item: BacklogItem): string | null {
  const parts: string[] = [];
  if (item.release_year != null) parts.push(String(item.release_year));
  switch (item.media_type) {
    case "game": {
      const platforms = item.meta?.platforms ?? [];
      if (platforms.length) parts.push(platforms.length > 1 ? `${platforms[0]} +${platforms.length - 1}` : platforms[0]);
      break;
    }
    case "series":
    case "anime": {
      const eps = item.meta?.episodes;
      if (eps) parts.push(`${eps} ep${eps === 1 ? "" : "s"}`);
      break;
    }
  }
  return parts.length ? parts.join(" · ") : null;
}

/**
 * One title at random for "Surprise Me": from what's still waiting when there
 * is any, otherwise from whatever is on screen. `random` is injectable so
 * tests can pin the pick.
 */
export function surprisePick<T extends Pick<BacklogItem, "status">>(
  items: T[],
  random: () => number = Math.random,
): T | null {
  const waiting = items.filter((i) => i.status === "backlog");
  const pool = waiting.length ? waiting : items;
  if (!pool.length) return null;
  return pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))];
}

/** Every rating a star control can hold, in order: 0.5 … 5. */
export const RATING_STEPS = Array.from({ length: 10 }, (_, i) => (i + 1) / 2);

/**
 * Keyboard steps for the star control, like a native radio group: arrows move
 * half a star, Home/End jump to the ends. Returns undefined for keys it
 * doesn't handle so the caller can let them through.
 */
export function ratingForKey(current: number | null, key: string): number | undefined {
  const value = current ?? 0;
  switch (key) {
    case "ArrowRight":
    case "ArrowUp":
      return Math.min(5, value + 0.5);
    case "ArrowLeft":
    case "ArrowDown":
      return Math.max(0.5, value - 0.5);
    case "Home":
      return 0.5;
    case "End":
      return 5;
    default:
      return undefined;
  }
}
