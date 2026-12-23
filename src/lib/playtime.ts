import type { BacklogItem } from "./types";
import type { DiaryEntry } from "./diary";
import { importExclusion } from "./import-cleanup";
import { matchLibrary, type PlaytimeRow } from "./steam-sync";

export type PlaytimeItem = Pick<BacklogItem, "id" | "external_id" | "title" | "cover_url" | "media_type" | "is_private">;
export type PlaytimeEntry = Pick<DiaryEntry, "item_id" | "logged_on" | "minutes">;

export type PlayedGame = { id: string; title: string; coverUrl: string | null; isPrivate: boolean; minutes: number };
export type SteamGamePlayed = { appid: string; title: string; coverUrl: string | null; isPrivate: boolean; hours: number };

export type Playtime = {
  /** Diary sessions (synced from Steam or logged by hand), most played first. */
  minutes: number;
  games: PlayedGame[];
  /**
   * Games Steam last saw played in the period, with no session here (from
   * before Steam was linked). Steam shares only all-time hours, so these never
   * count towards `minutes`.
   */
  steamOnly: SteamGamePlayed[];
};

/** Time played in a month ("2026-12") or a year ("2026"). */
export function buildPlaytime(
  period: string,
  entries: PlaytimeEntry[],
  items: PlaytimeItem[],
  steam: PlaytimeRow[],
  shareSafe = false,
): Playtime {
  const inPeriod = (date: string | null) => !!date?.startsWith(`${period}-`);
  const library = items.filter((i) => i.media_type === "game");
  const byId = new Map(library.map((i) => [i.id, i]));

  const logged = new Map<string, number>();
  for (const e of entries) {
    const item = byId.get(e.item_id);
    if (!item || !e.minutes || !inPeriod(e.logged_on) || (shareSafe && item.is_private)) continue;
    logged.set(item.id, (logged.get(item.id) ?? 0) + e.minutes);
  }
  const games = [...logged].map(([id, minutes]) => {
    const item = byId.get(id)!;
    return { id, title: item.title, coverUrl: item.cover_url, isPrivate: item.is_private, minutes };
  }).sort((a, b) => b.minutes - a.minutes || a.title.localeCompare(b.title));

  const matched = matchLibrary(steam, library);
  const steamOnly = steam.flatMap((row): SteamGamePlayed[] => {
    const item = matched.get(row.appid);
    if (!inPeriod(row.last_played) || row.minutes <= 0) return [];
    if (item ? logged.has(item.id) || (shareSafe && item.is_private) : row.dismissed || importExclusion(row.name) != null) return [];
    return [{
      appid: row.appid,
      title: item?.title ?? row.name,
      coverUrl: item?.cover_url ?? null,
      isPrivate: item?.is_private ?? false,
      hours: Math.round((row.minutes / 60) * 10) / 10,
    }];
  }).sort((a, b) => b.hours - a.hours || a.title.localeCompare(b.title));

  return { minutes: games.reduce((n, g) => n + g.minutes, 0), games, steamOnly };
}
