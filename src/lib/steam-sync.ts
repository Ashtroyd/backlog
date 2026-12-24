import { baseTitle } from "./game-title";

/** A game in a Steam library, as GetOwnedGames reports it. */
export type SteamGame = {
  appid: string;
  name: string;
  /** Lifetime minutes. */
  minutes: number;
  /** Unix seconds; 0 when never played. */
  lastPlayed: number;
  /** Minutes in the last two weeks. */
  recentMinutes: number;
};

/** The last total seen for a game (a row of steam_playtime). */
export type PlaytimeRow = { appid: string; name: string; minutes: number; last_played: string | null; dismissed: boolean };

/** The library side: a game title that came from Steam (external_id is the appid). */
export type SyncItem = { id: string; external_id: string; title: string; status: string; hours_played: number | null; updated_at: string };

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
  /** Playing games left untouched for a while: move to Paused. */
  pause: { itemId: string; title: string }[];
  /** Paused games played again: back to Playing. */
  resume: { itemId: string; title: string }[];
};

export type PauseAfterDays = 14 | 30 | null;

/** A diary entry holds at most a day. */
export const MAX_ENTRY_MINUTES = 1440;

const toDate = (unix: number) => new Date(unix * 1000).toISOString().slice(0, 10);
const toIso = (unix: number) => (unix > 0 ? new Date(unix * 1000).toISOString() : null);
const roundHours = (minutes: number) => Math.round((minutes / 60) * 10) / 10;

/**
 * Pairs Steam games with library titles. A Steam id match wins; a title
 * added from elsewhere (an IMDb id) matches by normalised name, but only
 * when exactly one game on each side has that name.
 */
export function matchLibrary<T extends Pick<SyncItem, "id" | "external_id" | "title">>(games: Pick<SteamGame, "appid" | "name">[], library: T[]): Map<string, T> {
  const matched = new Map<string, T>();
  const used = new Set<string>();
  const owned = new Set(games.map((g) => g.appid));
  for (const item of library) {
    if (!matched.has(item.external_id) && owned.has(item.external_id)) {
      matched.set(item.external_id, item);
      used.add(item.id);
    }
  }
  const count = <U,>(list: U[], key: (u: U) => string) => {
    const m = new Map<string, U[]>();
    for (const t of list) m.set(key(t), [...(m.get(key(t)) ?? []), t]);
    return m;
  };
  const freeItems = count(library.filter((i) => !used.has(i.id) && !/^\d+$/.test(i.external_id)), (i) => baseTitle(i.title));
  const freeGames = count(games.filter((g) => !matched.has(g.appid)), (g) => baseTitle(g.name));
  for (const [title, items] of freeItems) {
    const candidates = freeGames.get(title);
    if (title && items.length === 1 && candidates?.length === 1) matched.set(candidates[0].appid, items[0]);
  }
  return matched;
}

/**
 * Compares Steam's lifetime totals with the last ones seen. Each game played
 * since becomes a diary session on the day Steam says it was last played (a
 * long gap is split into day-sized entries on that date). The very first sync
 * records the totals and logs only the last two weeks, the one stretch of
 * history Steam shares: a whole lifetime would swamp the diary. Games not in
 * the library are still tracked, so adding one later only logs what comes after.
 */
export function planSteamSync(
  games: SteamGame[],
  previous: PlaytimeRow[],
  library: SyncItem[],
  today: string,
  { pauseAfterDays = null, now = new Date() }: { pauseAfterDays?: PauseAfterDays; now?: Date } = {},
): SyncPlan {
  const before = new Map(previous.map((row) => [row.appid, row]));
  const byAppid = matchLibrary(games, library);
  const baseline = previous.length === 0;
  const plan: SyncPlan = { baseline, entries: [], hours: [], snapshot: [], pause: [], resume: [] };
  const idleSince = pauseAfterDays ? now.getTime() - pauseAfterDays * 86_400_000 : null;

  for (const game of games) {
    const old = before.get(game.appid);
    const lastPlayed = toIso(game.lastPlayed);
    if (!old || old.minutes !== game.minutes || old.name !== game.name || old.last_played !== lastPlayed) {
      plan.snapshot.push({ appid: game.appid, name: game.name, minutes: game.minutes, last_played: lastPlayed });
    }
    const item = byAppid.get(game.appid);
    if (!item) continue;

    // First sync: the last two weeks. Later: everything since the last sync
    // (a game first seen after the baseline counts from zero).
    const delta = baseline
      ? Math.min(game.recentMinutes, game.minutes)
      : game.minutes - (old?.minutes ?? 0);
    if (delta > 0) {
      // Steam's last-played date, but never later than today (clock skew).
      const day = game.lastPlayed > 0 ? toDate(game.lastPlayed) : today;
      const loggedOn = day > today ? today : day;
      const keyBase = baseline ? `${game.appid}:recent:${game.minutes}` : `${game.appid}:${game.minutes}`;
      for (let left = delta, part = 0; left > 0; left -= MAX_ENTRY_MINUTES, part++) {
        plan.entries.push({
          itemId: item.id,
          title: item.title,
          appid: game.appid,
          key: `${keyBase}:${part}`,
          loggedOn,
          minutes: Math.min(left, MAX_ENTRY_MINUTES),
          replay: item.status === "completed",
        });
      }
    }
    // Played again after a pause: back to Playing. Left alone for a while,
    // on Steam and in Backlog: to Paused. Only for titles added from Steam;
    // a title added from IMDb may be played on another platform.
    if (delta > 0 && item.status === "on_hold") plan.resume.push({ itemId: item.id, title: item.title });
    if (
      idleSince != null && delta <= 0 && item.status === "in_progress" && item.external_id === game.appid &&
      game.lastPlayed > 0 && game.lastPlayed * 1000 < idleSince && Date.parse(item.updated_at) < idleSince
    ) plan.pause.push({ itemId: item.id, title: item.title });

    // Hours only go up: a title may also have time from other platforms.
    const steamHours = roundHours(game.minutes);
    const afterLog = Math.round(((item.hours_played ?? 0) + (delta > 0 ? delta / 60 : 0)) * 10) / 10;
    if (steamHours > afterLog) plan.hours.push({ itemId: item.id, hours: steamHours });
  }
  // Logging a session makes a title the most recent one, so the game played
  // last is logged last. (The sort is stable: a split session stays in order.)
  const playedAt = new Map(games.map((g) => [g.appid, g.lastPlayed]));
  plan.entries.sort((a, b) => playedAt.get(a.appid)! - playedAt.get(b.appid)!);
  return plan;
}

/** When Steam last saw each library game played (item id → ISO time). */
export function lastPlayedByItem(
  rows: Pick<PlaytimeRow, "appid" | "name" | "last_played">[],
  library: Pick<SyncItem, "id" | "external_id" | "title">[],
): Map<string, string> {
  const played = new Map(rows.map((r) => [r.appid, r.last_played]));
  const out = new Map<string, string>();
  for (const [appid, item] of matchLibrary(rows, library)) {
    const at = played.get(appid);
    if (at) out.set(item.id, at);
  }
  return out;
}

/** Newest first, counting a game as new when it was added or last played, whichever is later. */
export function sortByRecentPlay<T extends { id: string; created_at: string }>(items: T[], played: Map<string, string>): T[] {
  const at = new Map(items.map((i) => [i.id, Math.max(Date.parse(i.created_at) || 0, Date.parse(played.get(i.id) ?? "") || 0)]));
  return [...items].sort((a, b) => at.get(b.id)! - at.get(a.id)!);
}

/** "Playing on Steam": recently played, not dismissed, not already in the library (by id or title). */
export function steamSuggestions(
  rows: PlaytimeRow[],
  library: Pick<SyncItem, "external_id" | "title">[],
  now = new Date(),
  days = 14,
): PlaytimeRow[] {
  const since = now.getTime() - days * 86_400_000;
  const ids = new Set(library.map((i) => i.external_id));
  const titles = new Set(library.map((i) => baseTitle(i.title)));
  return rows
    .filter((r) => !r.dismissed && r.minutes > 0 && r.last_played && Date.parse(r.last_played) >= since)
    .filter((r) => !ids.has(r.appid) && !titles.has(baseTitle(r.name)))
    .sort((a, b) => b.last_played!.localeCompare(a.last_played!));
}

export type ImportStatus = "in_progress" | "on_hold" | "backlog";

/**
 * Owned Steam games that aren't in the library yet, with a starting status:
 * played in the last month → Playing, played before → Paused, never → Backlog.
 */
export function planSteamImport(
  rows: Pick<PlaytimeRow, "appid" | "name" | "minutes" | "last_played">[],
  library: Pick<SyncItem, "external_id" | "title">[],
  now = new Date(),
): { appid: string; name: string; minutes: number; last_played: string | null; status: ImportStatus }[] {
  const ids = new Set(library.map((i) => i.external_id));
  const titles = new Set(library.map((i) => baseTitle(i.title)));
  const recent = now.getTime() - 30 * 86_400_000;
  return rows
    .filter((r) => !ids.has(r.appid) && !titles.has(baseTitle(r.name)))
    .map((r) => ({
      ...r,
      status: r.minutes <= 0 ? "backlog" as const
        : r.last_played && Date.parse(r.last_played) >= recent ? "in_progress" as const
        : "on_hold" as const,
    }))
    .sort((a, b) => b.minutes - a.minutes || a.name.localeCompare(b.name));
}

/** A short line for the toast after a sync, or null when nothing changed. */
export function syncSummary(
  entries: Pick<PlannedEntry, "title" | "minutes">[],
  { paused = [], resumed = [], pauseAfterDays = null, recent = false }:
    { paused?: string[]; resumed?: string[]; pauseAfterDays?: PauseAfterDays; recent?: boolean } = {},
): string | null {
  const parts: string[] = [];
  const games = (titles: string[]) => (titles.length === 1 ? titles[0] : `${titles.length} games`);
  if (entries.length) {
    const byTitle = new Map<string, number>();
    for (const e of entries) byTitle.set(e.title, (byTitle.get(e.title) ?? 0) + e.minutes);
    const fmt = (m: number) => (m < 60 ? `${m}m` : `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ""}`);
    const total = [...byTitle.values()].reduce((a, b) => a + b, 0);
    const what = byTitle.size === 1 ? `${fmt(total)} of ${[...byTitle.keys()][0]}` : `${fmt(total)} across ${byTitle.size} games`;
    parts.push(`logged ${what}${recent ? " from the last two weeks" : ""}`);
  }
  if (resumed.length) parts.push(`${games(resumed)} back to Playing`);
  if (paused.length) parts.push(`paused ${games(paused)} (not played in ${pauseAfterDays === 14 ? "2 weeks" : "a month"})`);
  if (!parts.length) return null;
  return `Steam: ${parts.join("; ")}`;
}
