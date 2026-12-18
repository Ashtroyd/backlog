/** A game in a Steam library, as GetOwnedGames reports it. */
export type SteamGame = {
  appid: string;
  name: string;
  /** Lifetime minutes. */
  minutes: number;
  /** Unix seconds; 0 when never played. */
  lastPlayed: number;
};

/** The last total seen for a game (a row of steam_playtime). */
export type PlaytimeRow = { appid: string; name: string; minutes: number; last_played: string | null; dismissed: boolean };

/** The library side: a game title that came from Steam (external_id is the appid). */
export type SyncItem = { id: string; external_id: string; title: string; status: string; hours_played: number | null };

export type PlannedEntry = {
  itemId: string;
  title: string;
  appid: string;
  /** Key for a stable request id, so a repeated sync can't log twice. */
  key: string;
  loggedOn: string;
  minutes: number;
  replay: boolean;
};

export type SyncPlan = {
  /** First sync: totals are recorded as the starting point and nothing is logged. */
  baseline: boolean;
  entries: PlannedEntry[];
  /** Library games whose hours should rise to Steam's lifetime total. */
  hours: { itemId: string; hours: number }[];
  /** Snapshot rows that are new or changed. */
  snapshot: { appid: string; name: string; minutes: number; last_played: string | null }[];
};

/** A diary entry holds at most a day. */
export const MAX_ENTRY_MINUTES = 1440;

const toDate = (unix: number) => new Date(unix * 1000).toISOString().slice(0, 10);
const toIso = (unix: number) => (unix > 0 ? new Date(unix * 1000).toISOString() : null);
const roundHours = (minutes: number) => Math.round((minutes / 60) * 10) / 10;

/**
 * Compares Steam's lifetime totals with the last ones seen. Each game played
 * since becomes a diary session on the day Steam says it was last played (a
 * long gap is split into day-sized entries on that date). The very first sync
 * only records the totals: logging a whole lifetime would swamp the diary.
 * Games not in the library are still tracked, so adding one later only logs
 * what comes after.
 */
export function planSteamSync(
  games: SteamGame[],
  previous: PlaytimeRow[],
  library: SyncItem[],
  today: string,
): SyncPlan {
  const before = new Map(previous.map((row) => [row.appid, row]));
  const byAppid = new Map<string, SyncItem>();
  for (const item of library) if (!byAppid.has(item.external_id)) byAppid.set(item.external_id, item);
  const baseline = previous.length === 0;
  const plan: SyncPlan = { baseline, entries: [], hours: [], snapshot: [] };

  for (const game of games) {
    const old = before.get(game.appid);
    const lastPlayed = toIso(game.lastPlayed);
    if (!old || old.minutes !== game.minutes || old.name !== game.name || old.last_played !== lastPlayed) {
      plan.snapshot.push({ appid: game.appid, name: game.name, minutes: game.minutes, last_played: lastPlayed });
    }
    const item = byAppid.get(game.appid);
    if (!item) continue;

    // A game first seen after the baseline counts from zero: it's new to the library.
    const delta = baseline ? 0 : game.minutes - (old?.minutes ?? 0);
    if (delta > 0) {
      // Steam's last-played date, but never later than today (clock skew).
      const day = game.lastPlayed > 0 ? toDate(game.lastPlayed) : today;
      const loggedOn = day > today ? today : day;
      for (let left = delta, part = 0; left > 0; left -= MAX_ENTRY_MINUTES, part++) {
        plan.entries.push({
          itemId: item.id,
          title: item.title,
          appid: game.appid,
          key: `${game.appid}:${game.minutes}:${part}`,
          loggedOn,
          minutes: Math.min(left, MAX_ENTRY_MINUTES),
          replay: item.status === "completed",
        });
      }
    }
    // Hours only go up: a title may also have time from other platforms.
    const steamHours = roundHours(game.minutes);
    const afterLog = Math.round(((item.hours_played ?? 0) + (delta > 0 ? delta / 60 : 0)) * 10) / 10;
    if (steamHours > afterLog) plan.hours.push({ itemId: item.id, hours: steamHours });
  }
  return plan;
}

/** "Playing on Steam": recently played, not in the library, not dismissed. */
export function steamSuggestions(
  rows: PlaytimeRow[],
  libraryAppids: Set<string>,
  now = new Date(),
  days = 14,
): PlaytimeRow[] {
  const since = now.getTime() - days * 86_400_000;
  return rows
    .filter((r) => !r.dismissed && r.minutes > 0 && r.last_played && Date.parse(r.last_played) >= since && !libraryAppids.has(r.appid))
    .sort((a, b) => b.last_played!.localeCompare(a.last_played!));
}

/** A short line for the toast after a sync. */
export function syncSummary(entries: Pick<PlannedEntry, "title" | "minutes">[]): string | null {
  if (!entries.length) return null;
  const byTitle = new Map<string, number>();
  for (const e of entries) byTitle.set(e.title, (byTitle.get(e.title) ?? 0) + e.minutes);
  const fmt = (m: number) => (m < 60 ? `${m}m` : `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ""}`);
  if (byTitle.size === 1) {
    const [[title, minutes]] = [...byTitle];
    return `Steam: logged ${fmt(minutes)} of ${title}`;
  }
  const total = [...byTitle.values()].reduce((a, b) => a + b, 0);
  return `Steam: logged ${fmt(total)} across ${byTitle.size} games`;
}
