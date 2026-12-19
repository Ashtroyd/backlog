"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import { offlineGet, offlineSet } from "./offline-store";
import { useOnline } from "./use-online";
import { useAuth } from "./backlog-store";
import type { BacklogItem } from "./types";
import type { EpisodeAvailability } from "./episode-data";

type Saved = { availability: EpisodeAvailability; checkedAt: number };
type Watchable = Pick<BacklogItem, "id" | "media_type" | "external_id" | "progress" | "title">;

// Serialize sources across titles; Jikan has a small shared request budget.
let queue: Promise<unknown> = Promise.resolve();
export const episodeNotificationsKey = (userId: string) => `backlog:episode-notifications:v1:${userId}`;

/* Shared in-memory copy, so every shelf reads the same answer and a title
   shown on several shelves is only fetched once per caller. */
const cache = new Map<string, EpisodeAvailability>();
const listeners = new Set<() => void>();
let version = 0;

function publish(key: string, data: EpisodeAvailability) {
  cache.set(key, data);
  version++;
  for (const listener of listeners) listener();
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
const getVersion = () => version;
const getServerVersion = () => 0;

const cacheKey = (userId: string, item: Pick<BacklogItem, "media_type" | "external_id">) =>
  `episodes:v1:${userId}:${item.media_type}:${item.external_id}`;

function supported(item: Pick<BacklogItem, "media_type" | "external_id">) {
  if (item.media_type === "anime") return /^(?:kitsu:)?\d{1,9}$/.test(item.external_id);
  return item.media_type === "series" && /^\d{1,9}$/.test(item.external_id);
}

/** Keeps one title's availability fresh (hourly, and on returning to the tab). */
function watch(item: Watchable, userId: string, online: boolean): () => void {
  const key = cacheKey(userId, item);
  let alive = true;
  const refresh = async () => {
    const saved = await offlineGet<Saved>(key);
    if (!alive) return;
    if (saved && !cache.has(key)) publish(key, saved.availability);
    if (!online || document.visibilityState !== "visible" || (saved && Date.now() - saved.checkedAt < 3_600_000)) return;
    const work = async () => {
      if (!alive) return;
      try {
        const response = await fetch(`/api/episodes?type=${item.media_type}&id=${encodeURIComponent(item.external_id)}`, { signal: AbortSignal.timeout(35_000) });
        if (!response.ok) return;
        const { availability } = await response.json() as { availability: EpisodeAvailability | null };
        if (!availability || !alive) return;
        await offlineSet(key, { availability, checkedAt: Date.now() });
        if (!alive) return;
        publish(key, availability);
        // First check establishes a baseline, not a flood of old episodes.
        if (saved && availability.aired > saved.availability.aired && availability.aired > (item.progress ?? 0)) {
          let enabled = false;
          try { enabled = localStorage.getItem(episodeNotificationsKey(userId)) === "on"; } catch {}
          if (enabled && "Notification" in window && Notification.permission === "granted" && "serviceWorker" in navigator) {
            const registration = await navigator.serviceWorker.getRegistration();
            await registration?.showNotification("New episode available", {
              body: item.title, icon: "/icon-192.png", tag: `episode-${item.id}`,
              data: { url: `/${item.media_type === "anime" ? "anime" : "series"}?item=${item.id}` },
            });
          }
        }
      } catch { /* Keep the previous availability on a source/network failure. */ }
      finally { await new Promise((resolve) => setTimeout(resolve, 1100)); }
    };
    queue = queue.then(work, work);
  };
  void refresh();
  const interval = window.setInterval(() => void refresh(), 3_600_000);
  const onVisible = () => { if (document.visibilityState === "visible") void refresh(); };
  document.addEventListener("visibilitychange", onVisible);
  return () => {
    alive = false;
    clearInterval(interval);
    document.removeEventListener("visibilitychange", onVisible);
  };
}

/**
 * Aired / next-episode info for several series and anime at once, keyed by
 * item id (null while unknown, and for games and films). Fetches each title
 * one after another and keeps them fresh while mounted.
 */
export function useEpisodesMany(items: Watchable[]): Record<string, EpisodeAvailability | null> {
  const { session } = useAuth();
  const userId = session?.user.id;
  const online = useOnline();
  const current = useSyncExternalStore(subscribe, getVersion, getServerVersion);
  const watchList = items.filter(supported);
  // Re-run only when the set of titles (or what notifications compare to) changes.
  const signature = watchList.map((i) => `${i.id}:${i.media_type}:${i.external_id}:${i.progress ?? 0}`).join("|");
  useEffect(() => {
    if (!userId) return;
    const stops = watchList.map((item) => watch(item, userId, online));
    return () => stops.forEach((stop) => stop());
    // watchList is derived from items; signature captures what matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, userId, online]);
  return useMemo(() => {
    const out: Record<string, EpisodeAvailability | null> = {};
    for (const item of items) {
      out[item.id] = userId && supported(item) ? cache.get(cacheKey(userId, item)) ?? null : null;
    }
    return out;
    // `current` changes whenever the shared cache does.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, userId, current]);
}

/** One title's availability; see useEpisodesMany. */
export function useEpisodes(item: Watchable) {
  const many = useEpisodesMany(useMemo(() => [item], [item]));
  return many[item.id] ?? null;
}
