"use client";

import { useCallback, useEffect, useState } from "react";
import { fetchAllMyItems } from "./backlog-store";
import { offlineGet, offlineSet } from "./offline-store";
import { canHaveRelease, RELEASE_BATCH, releaseKey, type Release, type ReleaseItem } from "./releases";
import type { MediaType } from "./types";
import { useOnline } from "./use-online";

type Saved = { releases: Release[]; items: ReleaseItem[]; keys: string[]; checkedAt: number };
type State = {
  /** Null until there's anything to show, saved or fresh. */
  data: { releases: Release[]; items: ReleaseItem[] } | null;
  checking: boolean;
  /** Titles whose source didn't answer; their last known dates still show. */
  failed: number;
  error: boolean;
};

const FRESH = 3_600_000;
const TYPES: MediaType[] = ["series", "anime", "movie", "game"];

const slim = ({ id, media_type, external_id, title, cover_url, status, release_year }: ReleaseItem): ReleaseItem =>
  ({ id, media_type, external_id, title, cover_url, status, release_year });

async function fetchBatch(type: MediaType, ids: string[]): Promise<{ releases: Release[]; failed: string[] }> {
  try {
    const response = await fetch(`/api/releases?type=${type}&ids=${ids.map(encodeURIComponent).join(",")}`, { signal: AbortSignal.timeout(30_000) });
    if (!response.ok) throw new Error("unavailable");
    return await response.json();
  } catch {
    return { releases: [], failed: ids };
  }
}

/**
 * Release dates for everything in the library that can still have one. The
 * copy from last time draws straight away (and offline); it's checked again
 * when it's over an hour old or the library has changed.
 */
export function useReleases(userId: string): State & { retry: () => void } {
  const online = useOnline();
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<State>({ data: null, checking: true, failed: 0, error: false });

  useEffect(() => {
    let alive = true;
    const cacheKey = `releases:v1:${userId}`;
    (async () => {
      const saved = await offlineGet<Saved>(cacheKey);
      if (!alive) return;
      if (saved) setState({ data: saved, checking: online, failed: 0, error: false });
      let items: ReleaseItem[];
      try {
        items = (await fetchAllMyItems(userId)).filter((i) => canHaveRelease(i, new Date().getFullYear())).map(slim);
      } catch {
        if (alive) setState((s) => ({ ...s, checking: false, error: !s.data }));
        return;
      }
      if (!alive) return;
      const keyOf = (i: ReleaseItem) => releaseKey({ type: i.media_type, externalId: i.external_id });
      const keys = [...new Set(items.map(keyOf))].sort();
      const known = new Set(keys);
      const old = (saved?.releases ?? []).filter((r) => known.has(releaseKey(r)));
      if (!online) {
        setState({ data: saved ? { releases: old, items } : null, checking: false, failed: 0, error: !saved });
        return;
      }
      if (saved && attempt === 0 && Date.now() - saved.checkedAt < FRESH && saved.keys.join() === keys.join()) {
        setState({ data: { releases: old, items }, checking: false, failed: 0, error: false });
        return;
      }

      // Sorted, so people with the same titles share cached answers.
      const results = await Promise.all(TYPES.map(async (type) => {
        const ids = [...new Set(items.filter((i) => i.media_type === type).map((i) => i.external_id))].sort();
        const releases: Release[] = [];
        const failed: string[] = [];
        // One batch at a time per source: several of them have small request budgets.
        for (let i = 0; i < ids.length && alive; i += RELEASE_BATCH[type]) {
          const batch = await fetchBatch(type, ids.slice(i, i + RELEASE_BATCH[type]));
          releases.push(...batch.releases);
          failed.push(...batch.failed.map((externalId) => releaseKey({ type, externalId })));
        }
        return { releases, failed };
      }));
      if (!alive) return;
      const failed = new Set(results.flatMap((r) => r.failed));
      const releases = [...results.flatMap((r) => r.releases), ...old.filter((r) => failed.has(releaseKey(r)))];
      const nothing = keys.length > 0 && failed.size === keys.length && !old.length;
      // A partial answer is saved but counts as stale, so the next visit tries again.
      if (!nothing) void offlineSet<Saved>(cacheKey, { releases, items, keys, checkedAt: failed.size ? 0 : Date.now() });
      setState({ data: nothing ? null : { releases, items }, checking: false, failed: failed.size, error: nothing });
    })();
    return () => { alive = false; };
  }, [userId, online, attempt]);

  const retry = useCallback(() => {
    setState((s) => ({ ...s, checking: true, error: false }));
    setAttempt((n) => n + 1);
  }, []);
  return { ...state, retry };
}
