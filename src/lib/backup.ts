import type { BacklogItem } from "./types";
import type { WatchEpisode } from "./watch-history";

/**
 * JSON backup format. Pure helpers only (no Supabase), so they can be unit
 * tested. Version 1 was a bare array of items; version 2 wraps items and
 * the dated episode watch history together. Both are accepted on import.
 */

export const BACKUP_FORMAT = "backlog-backup";
export const BACKUP_VERSION = 2;

/** A row of `episode_watch_sessions`, minus `user_id`. */
export type BackupWatchSession = {
  id: string;
  item_id: string;
  watched_on: string;
  episodes: WatchEpisode[];
  is_rewatch: boolean;
  progress_before: number;
  progress_after: number;
  status_before: string;
  started_at_before: string | null;
  created_at: string;
};

export type BackupItem = Omit<BacklogItem, "user_id">;

export type BackupFile = {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  exported_at: string;
  items: BackupItem[];
  watch_sessions: BackupWatchSession[];
};

export type ParsedBackup = {
  items: BackupItem[];
  /** null for a version 1 file, which never carried watch history. */
  watchSessions: BackupWatchSession[] | null;
};

const WATCHABLE = new Set(["series", "anime"]);

function stripUser<T extends object>(row: T): Omit<T, "user_id"> {
  const { user_id: _user, ...rest } = row as T & { user_id?: unknown };
  return rest;
}

export function buildBackup(
  items: object[],
  watchSessions: object[],
  now: Date = new Date(),
): BackupFile {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exported_at: now.toISOString(),
    items: items.map(stripUser) as BackupItem[],
    watch_sessions: watchSessions.map(stripUser) as BackupWatchSession[],
  };
}

export function looksLikeItem(i: unknown): i is BackupItem {
  const x = i as BackupItem;
  return (
    !!x &&
    isUuid(x.id) &&
    typeof x.title === "string" &&
    typeof x.media_type === "string" &&
    ITEM_STATUSES.has(x.status)
  );
}

/*
 * Restore deletes the library before inserting, so anything Postgres would
 * reject (bad uuid, impossible date, unknown status, out-of-range integer)
 * must be filtered out here, or one bad row would fail the whole batch after
 * the old data is gone.
 */
const INT4_MAX = 2147483647;
const ITEM_STATUSES = new Set(["backlog", "in_progress", "on_hold", "completed", "dropped"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const isUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
const isCount = (n: unknown): n is number =>
  Number.isSafeInteger(n) && (n as number) >= 0 && (n as number) <= INT4_MAX;
const isPositive = (n: unknown): n is number => isCount(n) && n >= 1;

/** A real calendar date in YYYY-MM-DD form (rejects 2026-02-30). */
export function isIsoDate(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

const isTimestamp = (v: unknown): v is string =>
  typeof v === "string" && /^\d{4}-\d{2}-\d{2}[T ]/.test(v) && !Number.isNaN(Date.parse(v));

function looksLikeEpisode(e: unknown): e is WatchEpisode {
  const x = e as WatchEpisode;
  return (
    !!x &&
    typeof x === "object" &&
    isPositive(x.ordinal) &&
    isPositive(x.number) &&
    (x.season == null || isPositive(x.season)) &&
    (x.title == null || (typeof x.title === "string" && x.title.length <= 250))
  );
}

export function looksLikeWatchSession(s: unknown): s is BackupWatchSession {
  const x = s as BackupWatchSession;
  return (
    !!x &&
    typeof x === "object" &&
    isUuid(x.id) &&
    isUuid(x.item_id) &&
    isIsoDate(x.watched_on) &&
    Array.isArray(x.episodes) &&
    x.episodes.length >= 1 &&
    x.episodes.length <= 100 &&
    x.episodes.every(looksLikeEpisode) &&
    typeof x.is_rewatch === "boolean" &&
    isCount(x.progress_before) &&
    isCount(x.progress_after) &&
    x.progress_after >= x.progress_before &&
    ITEM_STATUSES.has(x.status_before) &&
    (x.started_at_before == null || isIsoDate(x.started_at_before)) &&
    isTimestamp(x.created_at)
  );
}

export function parseBackup(text: string): ParsedBackup | { error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { error: "Couldn't read that file." };
  }
  if (Array.isArray(parsed)) {
    return { items: parsed.filter(looksLikeItem), watchSessions: null };
  }
  const file = parsed as Partial<BackupFile> | null;
  if (
    !file ||
    typeof file !== "object" ||
    file.format !== BACKUP_FORMAT ||
    !Array.isArray(file.items)
  ) {
    return { error: "That file doesn't look like a Backlog backup." };
  }
  if (typeof file.version !== "number" || file.version > BACKUP_VERSION) {
    return { error: "That backup is from a newer version of Backlog. Reload and try again." };
  }
  return {
    items: file.items.filter(looksLikeItem),
    watchSessions: Array.isArray(file.watch_sessions)
      ? file.watch_sessions.filter(looksLikeWatchSession)
      : [],
  };
}

/**
 * The watch history to write back after a restore: the backup's sessions
 * plus any current ones the backup lacks (the backup wins on the same id),
 * kept only where their title is a series/anime in the restored library.
 * Restoring an older or partial backup therefore never loses history for
 * titles that come back.
 */
export function watchSessionsToRestore(
  items: BackupItem[],
  fromBackup: BackupWatchSession[] | null,
  current: BackupWatchSession[],
): BackupWatchSession[] {
  const watchable = new Set(
    items.filter((i) => WATCHABLE.has(i.media_type)).map((i) => i.id),
  );
  const byId = new Map<string, BackupWatchSession>();
  for (const s of current) byId.set(s.id, s);
  for (const s of fromBackup ?? []) byId.set(s.id, s);
  return [...byId.values()]
    .filter((s) => watchable.has(s.item_id))
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
}
