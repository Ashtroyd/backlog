"use client";

import { useEffect, useState } from "react";
import type { BacklogItem } from "./types";
import type { WatchEpisode } from "./watch-history";

// One request per show per page load, shared by the episode tracker and the
// ratings list in the same sheet. Failures aren't cached so a reopen retries.
const cache = new Map<string, Promise<WatchEpisode[]>>();

function load(externalId: string): Promise<WatchEpisode[]> {
  let pending = cache.get(externalId);
  if (!pending) {
    pending = fetch(`/api/episodes/catalogue?type=series&id=${encodeURIComponent(externalId)}`)
      .then(async (response) => {
        if (!response.ok) throw new Error("Unavailable");
        const result = await response.json();
        if (!Array.isArray(result.episodes)) throw new Error("Invalid list");
        return result.episodes as WatchEpisode[];
      });
    pending.catch(() => cache.delete(externalId));
    cache.set(externalId, pending);
  }
  return pending;
}

/**
 * The season/episode list for a series (from the catalogue API). Anime has
 * no catalogue, so it gets null straight away and callers fall back to
 * plain episode numbers.
 */
export function useEpisodeCatalogue(item: Pick<BacklogItem, "media_type" | "external_id">) {
  const isSeries = item.media_type === "series";
  const [state, setState] = useState<{ id: string; episodes: WatchEpisode[] | null; done: boolean } | null>(null);
  useEffect(() => {
    if (!isSeries) return;
    let alive = true;
    load(item.external_id).then(
      (episodes) => { if (alive) setState({ id: item.external_id, episodes, done: true }); },
      () => { if (alive) setState({ id: item.external_id, episodes: null, done: true }); },
    );
    return () => { alive = false; };
  }, [isSeries, item.external_id]);
  const current = state?.id === item.external_id ? state : null;
  return {
    catalogue: current?.episodes ?? null,
    loading: isSeries && !current?.done,
  };
}
