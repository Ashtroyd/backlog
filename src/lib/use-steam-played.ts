"use client";

import { useEffect, useState } from "react";
import { useAuth } from "./backlog-store";
import { offlineGet, offlineSet } from "./offline-store";
import { loadPlayed, onSteamChange, type PlayedRow } from "./steam-client";

const NONE: PlayedRow[] = [];
/** Kept between visits so the Library opens already in order. */
let memory: { userId: string; rows: PlayedRow[] } | null = null;

/** Steam's last-played dates, refreshed after each sync. Empty when Steam isn't linked. */
export function useSteamPlayed(enabled: boolean): PlayedRow[] {
  const { session } = useAuth();
  const userId = enabled ? (session?.user?.id ?? null) : null;
  const [state, setState] = useState(memory);

  useEffect(() => {
    if (!userId) return;
    let alive = true;
    let latest = 0;
    let fresh = false;
    const key = `steam-played:${userId}`;
    const show = (rows: PlayedRow[]) => {
      memory = { userId, rows };
      setState(memory);
    };
    const load = () => {
      const run = ++latest;
      loadPlayed(userId).then((rows) => {
        if (!alive || run !== latest) return;
        fresh = true;
        show(rows);
        void offlineSet(key, rows);
      }).catch(() => {
        // Offline: the saved copy keeps the order.
      });
    };
    if (memory?.userId !== userId) {
      offlineGet<PlayedRow[]>(key).then((rows) => {
        if (alive && !fresh && rows) show(rows);
      });
    }
    load();
    const stop = onSteamChange(load);
    return () => { alive = false; stop(); };
  }, [userId]);

  return userId && state?.userId === userId ? state.rows : NONE;
}
