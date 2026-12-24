import type { BacklogItem } from "./types";
import type { WatchEpisode } from "./watch-history";

/**
 * JSON backup format. Pure helpers only (no Supabase), so they can be unit
 * tested. Version 1 was a bare array of items; version 2 wraps items and
 * the dated episode watch history together. Both are accepted on import.
 * Each item carries its private note in `notes`, as version 1 files did,
 * although the database keeps notes in `item_notes`, not on the item.
 *
 * Restore deletes the library before inserting, so every row is rebuilt
 * here from an allow-list of the table's columns, with every key present
 * (supabase-js bulk insert sends a missing key as null, not the default)
 * and every value checked against the column's type and constraints. A row
 * Postgres would reject is dropped, so one bad row can't fail the batch.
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

export type BackupItem = Omit<BacklogItem, "user_id" | "notes_loaded">;

export type BackupFile = {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  exported_at: string;
  items: BackupItem[];
  watch_sessions: BackupWatchSession[];
};

export type ParsedBackup = {
  /** Insert-ready apart from `id` (still the file's) and `user_id`. */
  items: BackupItem[];
  /** null for a version 1 file, which never carried watch history. */
  watchSessions: BackupWatchSession[] | null;
};

/** `notes` is always null: notes are written to `item_notes` instead. */
export type ItemInsert = BackupItem & { user_id: string; notes: null };
export type WatchSessionInsert = BackupWatchSession & { user_id: string };
/** A row of `item_notes`; `notes` is trimmed and never blank. */
export type NoteInsert = { item_id: string; user_id: string; notes: string };
export type RestorePlan = { items: ItemInsert[]; sessions: WatchSessionInsert[]; notes: NoteInsert[] };
/** What the account holds now, read before anything is deleted. */
export type CurrentLibrary = { sessions: unknown[]; notes: ReadonlyMap<string, string> };

const WATCHABLE = new Set(["series", "anime"]);

function stripUser<T extends object>(row: T): Omit<T, "user_id"> {
  const { user_id: _user, ...rest } = row as T & { user_id?: unknown };
  return rest;
}

/** The same rule as `cleanNote` in item-notes: trimmed text, or null when blank. */
export function noteText(text: unknown): string | null {
  return typeof text === "string" && text.trim() ? text.trim() : null;
}

/**
 * The backup file. `notes` is every note the user has, by item id: the
 * caller must have loaded them all, so a file never silently lacks them.
 */
export function buildBackup(
  items: object[],
  watchSessions: object[],
  notes: ReadonlyMap<string, string>,
  now: Date = new Date(),
): BackupFile {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exported_at: now.toISOString(),
    items: items.map((row) => {
      const { notes_loaded: _loaded, ...item } = stripUser(row) as BackupItem & { notes_loaded?: unknown };
      return { ...item, notes: noteText(notes.get(item.id)) };
    }),
    watch_sessions: watchSessions.map(stripUser) as BackupWatchSession[],
  };
}

/* ---------- value checks, one per Postgres type ---------- */

const INT4_MIN = -2147483648;
const INT4_MAX = 2147483647;
const MEDIA_TYPES = new Set(["game", "movie", "series", "anime"]);
const ITEM_STATUSES = new Set(["backlog", "in_progress", "on_hold", "completed", "dropped"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Returned by a column check for a value Postgres would refuse. */
const BAD = Symbol("bad");
type Check = (v: unknown) => unknown;

const isUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
const isInt4 = (n: unknown): n is number =>
  Number.isSafeInteger(n) && (n as number) >= INT4_MIN && (n as number) <= INT4_MAX;
const isCount = (n: unknown): n is number => isInt4(n) && n >= 0;
const isPositive = (n: unknown): n is number => isCount(n) && n >= 1;

/** Postgres text refuses NUL, and JSON can't carry an unpaired surrogate. */
function isText(v: unknown): v is string {
  if (typeof v !== "string") return false;
  for (let i = 0; i < v.length; i++) {
    const c = v.charCodeAt(i);
    if (c === 0) return false;
    if (c >= 0xd800 && c <= 0xdbff) {
      const next = v.charCodeAt(i + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return false;
      i++;
    } else if (c >= 0xdc00 && c <= 0xdfff) return false;
  }
  return true;
}

/** Any JSON value whose strings (and keys) Postgres jsonb accepts. */
function isJsonSafe(v: unknown, depth = 0): boolean {
  if (depth > 100) return false;
  if (v === null || typeof v === "boolean") return true;
  if (typeof v === "number") return Number.isFinite(v);
  if (typeof v === "string") return isText(v);
  if (Array.isArray(v)) return v.every((x) => isJsonSafe(x, depth + 1));
  if (typeof v === "object")
    return Object.entries(v).every(([k, x]) => isText(k) && isJsonSafe(x, depth + 1));
  return false;
}

/** A real calendar date in YYYY-MM-DD form (rejects 2026-02-30 and year 0000). */
export function isIsoDate(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v) || v.startsWith("0000")) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

const TIMESTAMP =
  /^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,6})?)?(?:Z|[+-]\d{2}(?::?\d{2})?)?$/i;

/** An ISO timestamp on a real day with a real clock time. */
export function isTimestamp(v: unknown): v is string {
  if (typeof v !== "string") return false;
  const m = TIMESTAMP.exec(v);
  return (
    !!m && isIsoDate(m[1]) && Number(m[2]) <= 23 && Number(m[3]) <= 59 && Number(m[4] ?? 0) <= 59
  );
}

const one = (set: Set<string>): Check => (v) => (typeof v === "string" && set.has(v) ? v : BAD);
const text: Check = (v) => (isText(v) ? v : BAD);
const bool: Check = (v) => (typeof v === "boolean" ? v : BAD);
const int4: Check = (v) => (isInt4(v) ? v : BAD);
const count: Check = (v) => (isCount(v) ? v : BAD);
const date: Check = (v) => (isIsoDate(v) ? v : BAD);
const timestamp: Check = (v) => (isTimestamp(v) ? v : BAD);
const uuid: Check = (v) => (isUuid(v) ? v : BAD);
/** numeric(p,1): rounded to one place, as Postgres stores it, then range-checked. */
const numeric1 = (min: number, max: number): Check => (v) => {
  if (typeof v !== "number" || !Number.isFinite(v)) return BAD;
  const r = Math.round(v * 10) / 10;
  return r >= min && r <= max ? r : BAD;
};
const textArray: Check = (v) => (Array.isArray(v) && v.every(isText) ? v : BAD);
const jsonObject: Check = (v) =>
  v && typeof v === "object" && !Array.isArray(v) && isJsonSafe(v) ? v : BAD;
const episodes: Check = (v) => {
  if (!Array.isArray(v) || v.length < 1 || v.length > 100) return BAD;
  const out: WatchEpisode[] = [];
  for (const e of v as Partial<WatchEpisode>[]) {
    if (!e || typeof e !== "object" || !isPositive(e.ordinal) || !isPositive(e.number)) return BAD;
    if (e.season != null && !isPositive(e.season)) return BAD;
    if (e.title != null && !(isText(e.title) && e.title.length <= 250)) return BAD;
    out.push({ ordinal: e.ordinal, season: e.season ?? null, number: e.number, title: e.title ?? null });
  }
  return out;
};

/**
 * A column: its check, and what to send when the file lacks the key (or
 * has null in a not-null column). `required` columns have no default and
 * are not null, so a row without them is dropped. Otherwise `fallback`
 * is the table default, or null for a nullable column.
 */
type Column = { check: Check; required?: true; fallback?: (now: string) => unknown };
const req = (check: Check): Column => ({ check, required: true });
const opt = (check: Check): Column => ({ check, fallback: () => null });
const def = (check: Check, fallback: (now: string) => unknown): Column => ({ check, fallback });
const nullable = (c: Column) => !c.required && c.fallback?.("") === null;

/** public.items (0001 plus every later ALTER), minus id and user_id. */
const ITEM_COLUMNS: Record<Exclude<keyof BackupItem, "id">, Column> = {
  media_type: req(one(MEDIA_TYPES)),
  external_id: req(text),
  title: req(text),
  cover_url: opt(text),
  release_year: opt(int4),
  genres: def(textArray, () => []),
  meta: def(jsonObject, () => ({})),
  status: def(one(ITEM_STATUSES), () => "backlog"),
  rating: opt(numeric1(0.5, 5)),
  review: opt(text),
  created_at: def(timestamp, (now) => now),
  updated_at: def(timestamp, (now) => now),
  completed_at: opt(timestamp),
  is_private: def(bool, () => false),
  started_at: opt(date),
  is_favorite: def(bool, () => false),
  progress: opt(count),
  hours_played: opt(numeric1(0, 99999.9)),
  notes: opt(text),
  pinned_at: opt(timestamp),
  live_service: def(bool, () => false),
  current_thoughts: opt(text),
};

/** public.episode_watch_sessions, minus user_id. */
const SESSION_COLUMNS: Record<keyof BackupWatchSession, Column> = {
  id: req(uuid),
  item_id: req(uuid),
  watched_on: req(date),
  episodes: req(episodes),
  is_rewatch: def(bool, () => false),
  progress_before: req(count),
  progress_after: req(count),
  status_before: req(one(ITEM_STATUSES)),
  started_at_before: opt(date),
  created_at: def(timestamp, (now) => now),
};

function buildRow(raw: unknown, columns: Record<string, Column>, now: string) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const src = raw as Record<string, unknown>;
  const row: Record<string, unknown> = {};
  for (const [key, col] of Object.entries(columns)) {
    const v = src[key];
    if (v === undefined || (v === null && !nullable(col))) {
      if (col.required) return null;
      row[key] = col.fallback!(now);
      continue;
    }
    if (v === null) {
      row[key] = null;
      continue;
    }
    const checked = col.check(v);
    if (checked === BAD) return null;
    row[key] = checked;
  }
  return row;
}

/** An insert-ready item (keeping the file's id for matching), or null if Postgres would refuse it. */
export function normalizeItem(raw: unknown, now: string = new Date().toISOString()): BackupItem | null {
  const id = (raw as { id?: unknown } | null)?.id;
  if (!isUuid(id)) return null;
  const row = buildRow(raw, ITEM_COLUMNS, now);
  return row ? ({ id, ...row } as BackupItem) : null;
}

/** An insert-ready watch session, or null if Postgres would refuse it. */
export function normalizeWatchSession(
  raw: unknown,
  now: string = new Date().toISOString(),
): BackupWatchSession | null {
  const row = buildRow(raw, SESSION_COLUMNS, now) as BackupWatchSession | null;
  return row && row.progress_after >= row.progress_before ? row : null;
}

/** Light shape check for the legacy localStorage library (kept for that path). */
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

/** Kept for callers that only need a yes/no. */
export function looksLikeWatchSession(s: unknown): s is BackupWatchSession {
  return normalizeWatchSession(s) !== null;
}

/**
 * Valid items only, one per file id and one per (media_type, external_id),
 * first one wins. At most one favourite per section: later ones are kept
 * as titles but lose the favourite flag (the one_favorite_per_section index).
 */
export function cleanItems(raw: unknown[], now: string = new Date().toISOString()): BackupItem[] {
  const ids = new Set<string>();
  const keys = new Set<string>();
  const favourites = new Set<string>();
  const out: BackupItem[] = [];
  for (const r of raw) {
    const item = normalizeItem(r, now);
    if (!item) continue;
    const key = `${item.media_type}\u0000${item.external_id}`;
    if (ids.has(item.id) || keys.has(key)) continue;
    ids.add(item.id);
    keys.add(key);
    if (item.is_favorite) {
      if (favourites.has(item.media_type)) item.is_favorite = false;
      else favourites.add(item.media_type);
    }
    out.push(item);
  }
  return out;
}

function cleanSessions(raw: unknown[], now: string): BackupWatchSession[] {
  return raw
    .map((s) => normalizeWatchSession(s, now))
    .filter((s): s is BackupWatchSession => s !== null);
}

/** Numeric strings count as numbers; a v2-shaped object without a version is version 2. */
function readVersion(v: unknown): number | null {
  if (v == null) return BACKUP_VERSION;
  const n = typeof v === "string" && /^\s*\d+\s*$/.test(v) ? Number(v) : v;
  return typeof n === "number" && Number.isInteger(n) && n >= 1 ? n : null;
}

export function parseBackup(
  text: string,
  now: Date = new Date(),
): ParsedBackup | { error: string } {
  const stamp = now.toISOString();
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { error: "Couldn't read that file." };
  }
  if (Array.isArray(parsed)) {
    return { items: cleanItems(parsed, stamp), watchSessions: null };
  }
  const file = parsed as { format?: unknown; version?: unknown; items?: unknown; watch_sessions?: unknown } | null;
  if (!file || typeof file !== "object" || file.format !== BACKUP_FORMAT || !Array.isArray(file.items)) {
    return { error: "That file doesn't look like a Backlog backup." };
  }
  const version = readVersion(file.version);
  if (version === null) return { error: "That file doesn't look like a Backlog backup." };
  if (version > BACKUP_VERSION) {
    return { error: "That backup is from a newer version of Backlog. Reload and try again." };
  }
  return {
    items: cleanItems(file.items, stamp),
    watchSessions: Array.isArray(file.watch_sessions) ? cleanSessions(file.watch_sessions, stamp) : [],
  };
}

/**
 * The watch history to write back after a restore: the backup's sessions
 * plus any current ones the backup lacks (the backup wins on the same id),
 * kept only where their title is a series/anime in the restored library.
 * Restoring an older or partial backup therefore never loses history for
 * titles that come back. Ids here are still the file's / the database's.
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

/**
 * The note each restored title should have, keyed by the file's item id:
 * the file's own note, or else the current note for that id (a file from
 * an older version may have none). Blank notes are dropped.
 */
export function notesToRestore(
  items: Pick<BackupItem, "id" | "notes">[],
  current: ReadonlyMap<string, string>,
): Map<string, string> {
  const out = new Map<string, string>();
  for (const { id, notes } of items) {
    const text = noteText(notes) ?? noteText(current.get(id));
    if (text) out.set(id, text);
  }
  return out;
}

/** `item_notes` rows that put a snapshot back under its own item ids (for rollback). */
export function noteRows(notes: ReadonlyMap<string, string>, userId: string): NoteInsert[] {
  return [...notes].flatMap(([item_id, text]) => {
    const clean = noteText(text);
    return clean ? [{ item_id, user_id: userId, notes: clean }] : [];
  });
}

/**
 * Everything to insert after the library is cleared. Every item and session
 * gets a fresh id, so a file from another account, or with ids still in use
 * anywhere, can't collide; sessions and notes follow their item to its new
 * id. Current sessions (raw rows from the database) and notes are matched
 * to the file's item ids. Items go in with `notes` null; their notes go to
 * `item_notes` after them.
 */
export function planRestore(
  parsed: ParsedBackup,
  current: CurrentLibrary,
  userId: string,
  newId: () => string = () => crypto.randomUUID(),
  now: Date = new Date(),
): RestorePlan {
  const stamp = now.toISOString();
  const currentSessions = cleanSessions(current.sessions.map((s) => stripUser(s as object)), stamp);
  const sessions = watchSessionsToRestore(parsed.items, parsed.watchSessions, currentSessions);
  const idFor = new Map(parsed.items.map((i) => [i.id, newId()]));
  const notes = notesToRestore(parsed.items, current.notes);
  return {
    items: parsed.items.map((i) => ({ ...i, id: idFor.get(i.id)!, user_id: userId, notes: null })),
    sessions: sessions.map((s) => ({
      ...s,
      id: newId(),
      item_id: idFor.get(s.item_id)!,
      user_id: userId,
    })),
    notes: [...notes].map(([fileId, text]) => ({ item_id: idFor.get(fileId)!, user_id: userId, notes: text })),
  };
}
