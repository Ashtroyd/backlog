import type { BacklogItem } from "./types";
import type { WatchEpisode } from "./watch-history";

/**
 * JSON backup format. Pure helpers only (no Supabase), so they can be unit
 * tested. Version 1 was a bare array of items; version 2 wraps items with
 * the dated episode watch history and, since December 2026, diary entries,
 * episode ratings and top picks. Older files of either version still import:
 * a missing array means the file has none. Each item carries its private
 * note in `notes`, as version 1 files did, although the database keeps
 * notes in `item_notes`, not on the item.
 *
 * Restore works in place (see `planRestore`). Every row is rebuilt here from
 * an allow-list of the table's columns, with every key present (supabase-js
 * bulk insert sends a missing key as null, not the default) and every value
 * checked against the column's type and constraints. A row Postgres would
 * reject is dropped, so one bad row can't fail the batch.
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

/** A row of `diary_entries`, minus `user_id`. */
export type BackupDiaryEntry = {
  id: string;
  item_id: string;
  logged_on: string;
  minutes: number | null;
  rating: number | null;
  note: string | null;
  is_rewatch: boolean;
  finished: boolean;
  created_at: string;
};

/** A row of `episode_ratings`, minus `user_id`. Keyed by (item_id, kind, key). */
export type BackupEpisodeRating = {
  item_id: string;
  kind: "episode" | "season";
  key: number;
  rating: number | null;
  note: string | null;
  updated_at: string;
};

/** A row of `top_picks`, minus `user_id`. `month` is "YYYY-MM", `position` 1 to 5. */
export type BackupTopPick = {
  id: string;
  item_id: string;
  month: string;
  position: number;
  created_at: string;
};

export type BackupItem = Omit<BacklogItem, "user_id" | "notes_loaded">;

export type BackupFile = {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  exported_at: string;
  items: BackupItem[];
  watch_sessions: BackupWatchSession[];
  /** Missing from files made before December 2026. */
  diary_entries?: BackupDiaryEntry[];
  episode_ratings?: BackupEpisodeRating[];
  top_picks?: BackupTopPick[];
};

export type ParsedBackup = {
  /** Valid rows only, ids still the file's. Missing arrays are empty. */
  items: BackupItem[];
  watchSessions: BackupWatchSession[];
  diaryEntries: BackupDiaryEntry[];
  episodeRatings: BackupEpisodeRating[];
  topPicks: BackupTopPick[];
  /**
   * The columns each file item really had, by file id. An older file lacks
   * newer columns; `items` fills them with defaults for inserting, but a
   * title that stays keeps its own value for any column the file lacks.
   */
  itemKeys: ReadonlyMap<string, ReadonlySet<string>>;
};

/** `notes` is always null: notes are written to `item_notes` instead. */
export type ItemInsert = BackupItem & { user_id: string; notes: null };
export type WatchSessionInsert = BackupWatchSession & { user_id: string };
export type DiaryInsert = BackupDiaryEntry & { user_id: string };
export type RatingInsert = BackupEpisodeRating & { user_id: string };
export type TopPickInsert = BackupTopPick & { user_id: string };
/** A row of `item_notes`; `notes` is trimmed and never blank. */
export type NoteInsert = { item_id: string; user_id: string; notes: string };
/** A note to upsert, with the note it replaces (null when there was none), for undo. */
export type NoteWrite = NoteInsert & { previous: string | null };
/** An `items` update by id. */
export type ItemPatch = { id: string; patch: Record<string, unknown> };

export type RestorePlan = {
  /** File item id to the id the title has after the restore. */
  idFor: Map<string, string>;
  /** Current titles to move off their external id and favourite flag before `update`. */
  park: ItemPatch[];
  /** Current titles to change (only columns that differ, plus any parked ones). */
  update: ItemPatch[];
  /** Titles new to the account, with fresh ids. */
  insert: ItemInsert[];
  /** Current titles the file lacks: deleted last, with everything tied to them. */
  remove: string[];
  /** Top picks of removed titles that hold a slot a file pick needs: deleted before `topPicks`. */
  clearTopPicks: string[];
  /** Rows the file has and the account lacks, with fresh ids. */
  sessions: WatchSessionInsert[];
  diaryEntries: DiaryInsert[];
  episodeRatings: RatingInsert[];
  topPicks: TopPickInsert[];
  notes: NoteWrite[];
  /** How many current titles stay (matched to the file). */
  kept: number;
};

export type UndoPlan = {
  deleteSessions: string[];
  deleteDiaryEntries: string[];
  deleteEpisodeRatings: { item_id: string; kind: string; keys: number[] }[];
  deleteTopPicks: string[];
  /** Picks `clearTopPicks` deleted, re-added while their titles still exist (skipped if still there). */
  reinsertClearedPicks: Record<string, unknown>[];
  putNotes: NoteInsert[];
  clearNotes: string[];
  deleteItems: string[];
  park: ItemPatch[];
  reinsertItems: Record<string, unknown>[];
  restore: ItemPatch[];
  reinsertChildren: {
    sessions: Record<string, unknown>[];
    diaryEntries: Record<string, unknown>[];
    episodeRatings: Record<string, unknown>[];
    topPicks: Record<string, unknown>[];
    notes: NoteInsert[];
  };
};

/** What the account holds now (raw rows from the database), read before anything changes. */
export type CurrentLibrary = {
  items: unknown[];
  sessions: unknown[];
  notes: ReadonlyMap<string, string>;
  diaryEntries: unknown[];
  episodeRatings: unknown[];
  topPicks: unknown[];
};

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
  more: { diaryEntries?: object[]; episodeRatings?: object[]; topPicks?: object[] } = {},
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
    diary_entries: (more.diaryEntries ?? []).map(stripUser) as BackupDiaryEntry[],
    episode_ratings: (more.episodeRatings ?? []).map(stripUser) as BackupEpisodeRating[],
    top_picks: (more.topPicks ?? []).map(stripUser) as BackupTopPick[],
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
/** numeric(2,1) in half steps from 0.5 to 5, as diary and episode ratings allow. */
const halfStar: Check = (v) =>
  typeof v === "number" && Number.isFinite(v) && v >= 0.5 && v <= 5 && Number.isInteger(v * 2) ? v : BAD;
const intRange = (min: number, max: number): Check => (v) => (isInt4(v) && v >= min && v <= max ? v : BAD);
/** char_length counts code points, not UTF-16 units. */
const textUpTo = (max: number): Check => (v) => (isText(v) && [...v].length <= max ? v : BAD);
const month: Check = (v) =>
  typeof v === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(v) && !v.startsWith("0000") ? v : BAD;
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

/** public.diary_entries, minus user_id. */
const DIARY_COLUMNS: Record<keyof BackupDiaryEntry, Column> = {
  id: req(uuid),
  item_id: req(uuid),
  logged_on: req(date),
  minutes: opt(intRange(1, 1440)),
  rating: opt(halfStar),
  note: opt(textUpTo(2000)),
  is_rewatch: def(bool, () => false),
  finished: def(bool, () => false),
  created_at: def(timestamp, (now) => now),
};

/** public.episode_ratings, minus user_id. */
const RATING_COLUMNS: Record<keyof BackupEpisodeRating, Column> = {
  item_id: req(uuid),
  kind: req(one(new Set(["episode", "season"]))),
  key: req(intRange(0, 100000)),
  rating: opt(halfStar),
  note: opt(textUpTo(1000)),
  updated_at: def(timestamp, (now) => now),
};

/** public.top_picks, minus user_id. */
const TOP_PICK_COLUMNS: Record<keyof BackupTopPick, Column> = {
  id: req(uuid),
  item_id: req(uuid),
  month: req(month),
  position: req(intRange(1, 5)),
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

/** The columns a raw row really has: set, and not null where the column can't be null. */
function presentKeys(raw: unknown, columns: Record<string, Column>): Set<string> {
  const out = new Set<string>();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  const src = raw as Record<string, unknown>;
  for (const [key, col] of Object.entries(columns)) {
    const v = src[key];
    if (v !== undefined && (v !== null || nullable(col))) out.add(key);
  }
  return out;
}

/** The columns each raw item has, by its id; the first row with an id wins, as in `cleanItems`. */
function itemKeysOf(raw: unknown[]): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const r of raw) {
    const id = (r as { id?: unknown } | null)?.id;
    if (isUuid(id) && !out.has(id)) out.set(id, presentKeys(r, ITEM_COLUMNS));
  }
  return out;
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

/** An insert-ready diary entry, or null if Postgres would refuse it. */
export function normalizeDiaryEntry(raw: unknown, now: string = new Date().toISOString()): BackupDiaryEntry | null {
  return buildRow(raw, DIARY_COLUMNS, now) as BackupDiaryEntry | null;
}

/** An insert-ready episode rating, or null (the table needs a rating or a note). */
export function normalizeEpisodeRating(raw: unknown, now: string = new Date().toISOString()): BackupEpisodeRating | null {
  const row = buildRow(raw, RATING_COLUMNS, now) as BackupEpisodeRating | null;
  return row && (row.rating !== null || row.note !== null) ? row : null;
}

/** An insert-ready top pick, or null if Postgres would refuse it. */
export function normalizeTopPick(raw: unknown, now: string = new Date().toISOString()): BackupTopPick | null {
  return buildRow(raw, TOP_PICK_COLUMNS, now) as BackupTopPick | null;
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

/** Every valid row of an array from the file; anything that isn't an array means none. */
function cleanRows<T>(raw: unknown, normalize: (row: unknown, now: string) => T | null, now: string): T[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((r) => normalize(r, now)).filter((r): r is T => r !== null);
}

/** Numeric strings count as numbers; a v2-shaped object without a version is version 2. */
function readVersion(v: unknown): number | null {
  if (v == null) return BACKUP_VERSION;
  const n = typeof v === "string" && /^\s*\d+\s*$/.test(v) ? Number(v) : v;
  return typeof n === "number" && Number.isInteger(n) && n >= 1 ? n : null;
}

/**
 * Reads a backup file. Version 1 (a bare array) and older version 2 files
 * lack some arrays; a missing array means the file has nothing of that kind,
 * never "delete what's there".
 */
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
    return {
      items: cleanItems(parsed, stamp), watchSessions: [], diaryEntries: [], episodeRatings: [], topPicks: [],
      itemKeys: itemKeysOf(parsed),
    };
  }
  const file = parsed as Partial<Record<keyof BackupFile, unknown>> | null;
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
    watchSessions: cleanRows(file.watch_sessions, normalizeWatchSession, stamp),
    diaryEntries: cleanRows(file.diary_entries, normalizeDiaryEntry, stamp),
    episodeRatings: cleanRows(file.episode_ratings, normalizeEpisodeRating, stamp),
    topPicks: cleanRows(file.top_picks, normalizeTopPick, stamp),
    itemKeys: itemKeysOf(file.items),
  };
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

/* ---------- restore in place ---------- */

type Row = Record<string, unknown>;

const itemKey = (row: { media_type?: unknown; external_id?: unknown }) =>
  `${String(row.media_type)}\u0000${String(row.external_id)}`;

/** The same instant written two ways ("…Z" and "…+00:00") compares equal. */
function instant(v: unknown): string {
  const ms = typeof v === "string" ? Date.parse(v) : NaN;
  return Number.isNaN(ms) ? String(v) : String(ms);
}
const num = (v: unknown) => (v == null ? null : Number(v));

/** What makes two watch sessions the same one, whatever their ids. */
function sessionPrint(s: Row): string {
  const episodes = Array.isArray(s.episodes)
    ? (s.episodes as Partial<WatchEpisode>[]).map((e) => [e?.ordinal, e?.season ?? null, e?.number, e?.title ?? null])
    : null;
  return JSON.stringify([
    s.item_id, s.watched_on, episodes, !!s.is_rewatch, num(s.progress_before), num(s.progress_after), instant(s.created_at),
  ]);
}

/** What makes two diary entries the same one, whatever their ids. */
function diaryPrint(d: Row): string {
  return JSON.stringify([
    d.item_id, d.logged_on, num(d.minutes), num(d.rating), d.note ?? null, !!d.is_rewatch, !!d.finished, instant(d.created_at),
  ]);
}

const ratingKey = (r: Row) => `${String(r.item_id)}|${String(r.kind)}|${Number(r.key)}`;

/**
 * A restored title's note, never dropping text: the current note stays, and
 * the file's note is added after a blank line unless the current one already
 * contains it. With only one of them, that one. Null when both are blank.
 */
export function mergeNote(current: unknown, file: unknown): string | null {
  const mine = noteText(current);
  const theirs = noteText(file);
  if (!mine || !theirs) return mine ?? theirs;
  return mine.includes(theirs) ? mine : `${mine}\n\n${theirs}`;
}

/** A temporary external id that frees a title's real one while titles swap. */
export const parkedExternalId = (id: string) => `restoring:${id}`;

/**
 * Plans an in-place restore. Each title in the file is matched to a current
 * title (by id when the id is one of the user's titles, otherwise by media
 * type and external id) and updated, keeping its id, so everything tied to
 * it (comments from friends, notifications, alert state, history) stays.
 * Unmatched titles are inserted with fresh ids; current titles the file
 * lacks are removed last.
 *
 * Titles that must give up their external id or favourite flag for another
 * title are "parked" first, so no single write breaks the unique key or
 * one_favorite_per_section.
 *
 * History, diary entries, episode ratings and top picks the file has but
 * the account lacks are added with fresh ids; current rows always win.
 * Notes are merged so no text is lost (`mergeNote`).
 */
export function planRestore(
  parsed: ParsedBackup,
  current: CurrentLibrary,
  userId: string,
  newId: () => string = () => crypto.randomUUID(),
  now: Date = new Date(),
): RestorePlan {
  const stamp = now.toISOString();
  const currentItems = current.items as Row[];
  const byId = new Map(currentItems.map((r) => [String(r.id), r]));
  const byKey = new Map(currentItems.map((r) => [itemKey(r), r]));

  // 1. Match: by id first, then by key among the titles still unclaimed.
  const idFor = new Map<string, string>();
  const claimed = new Set<string>();
  for (const f of parsed.items) {
    if (byId.has(f.id) && !claimed.has(f.id)) {
      idFor.set(f.id, f.id);
      claimed.add(f.id);
    }
  }
  for (const f of parsed.items) {
    if (idFor.has(f.id)) continue;
    const c = byKey.get(itemKey(f));
    if (c && !claimed.has(String(c.id))) {
      idFor.set(f.id, String(c.id));
      claimed.add(String(c.id));
    }
  }
  const inserted = new Set<string>();
  for (const f of parsed.items) {
    if (idFor.has(f.id)) continue;
    const id = newId();
    idFor.set(f.id, id);
    inserted.add(id);
  }
  const remove = currentItems.map((r) => String(r.id)).filter((id) => !claimed.has(id));
  const removed = new Set(remove);
  const finalKeys = new Set(parsed.items.map(itemKey));

  // 2. Items: park, update, insert. A title that stays takes only the
  // columns the file really has (an older file lacks newer ones, and their
  // defaults must not blank what's here), never its created_at, and stays
  // private if either the file or the account says so.
  const park: ItemPatch[] = [];
  const update: ItemPatch[] = [];
  const insert: ItemInsert[] = [];
  const parkPatch = (id: string) => ({ id, patch: { external_id: parkedExternalId(id), is_favorite: false } });
  const has = (f: BackupItem, k: string) => parsed.itemKeys.get(f.id)?.has(k) ?? true;
  // Sections the file names a favourite for; a title whose file row lacks the
  // flag keeps its own only where the file names none (one per section).
  const favourites = new Set(
    parsed.items
      .filter((f) => f.is_favorite && (inserted.has(idFor.get(f.id)!) || has(f, "is_favorite")))
      .map((f) => f.media_type),
  );
  for (const f of parsed.items) {
    const id = idFor.get(f.id)!;
    if (inserted.has(id)) {
      insert.push({ ...f, id, user_id: userId, notes: null });
      continue;
    }
    const c = byId.get(id)!;
    const values: Row = {};
    for (const [k, v] of Object.entries(f)) {
      if (k !== "id" && k !== "notes" && k !== "created_at" && has(f, k)) values[k] = v;
    }
    if (!has(f, "is_favorite")) {
      const keeps = c.is_favorite === true && c.media_type === f.media_type && !favourites.has(f.media_type);
      if (keeps) favourites.add(f.media_type);
      values.is_favorite = keeps;
    }
    values.is_private = (has(f, "is_private") && f.is_private === true) || c.is_private === true;
    const staysFavourite = values.is_favorite === true && f.media_type === c.media_type;
    const parked = itemKey(c) !== itemKey(f) || (c.is_favorite === true && !staysFavourite);
    if (parked) park.push(parkPatch(id));
    const was = buildRow(c, ITEM_COLUMNS, stamp) ?? {};
    const patch: Row = {};
    for (const [k, v] of Object.entries(values)) {
      if (parked && (k === "external_id" || k === "is_favorite")) patch[k] = v;
      else if (JSON.stringify(was[k]) !== JSON.stringify(v)) patch[k] = v;
    }
    if (Object.keys(patch).length) update.push({ id, patch });
  }
  for (const id of remove) {
    const c = byId.get(id)!;
    if (c.is_favorite === true || finalKeys.has(itemKey(c))) park.push(parkPatch(id));
  }

  // 3. Child rows, remapped to the matched or new id. Current rows always win.
  const fileItem = new Map(parsed.items.map((i) => [i.id, i]));
  const watchable = (fileItemId: string) => WATCHABLE.has(fileItem.get(fileItemId)?.media_type ?? "");
  const live = (r: Row) => !removed.has(String(r.item_id));

  const sessionIds = new Set((current.sessions as Row[]).map((s) => String(s.id)));
  const sessionPrints = new Set((current.sessions as Row[]).map(sessionPrint));
  const sessions: WatchSessionInsert[] = [];
  for (const s of [...parsed.watchSessions].sort((a, b) => a.created_at.localeCompare(b.created_at))) {
    if (!fileItem.has(s.item_id) || !watchable(s.item_id) || sessionIds.has(s.id)) continue;
    const row = { ...s, item_id: idFor.get(s.item_id)! };
    const print = sessionPrint(row);
    if (sessionPrints.has(print)) continue;
    sessionPrints.add(print);
    sessionIds.add(s.id);
    sessions.push({ ...row, id: newId(), user_id: userId });
  }

  const diaryIds = new Set((current.diaryEntries as Row[]).map((d) => String(d.id)));
  const diaryPrints = new Set((current.diaryEntries as Row[]).map(diaryPrint));
  const diaryEntries: DiaryInsert[] = [];
  for (const d of parsed.diaryEntries) {
    if (!fileItem.has(d.item_id) || diaryIds.has(d.id)) continue;
    const row = { ...d, item_id: idFor.get(d.item_id)! };
    const print = diaryPrint(row);
    if (diaryPrints.has(print)) continue;
    diaryPrints.add(print);
    diaryIds.add(d.id);
    diaryEntries.push({ ...row, id: newId(), user_id: userId });
  }

  const ratingKeys = new Set((current.episodeRatings as Row[]).map(ratingKey));
  const episodeRatings: RatingInsert[] = [];
  for (const r of parsed.episodeRatings) {
    if (!fileItem.has(r.item_id) || !watchable(r.item_id)) continue;
    const row = { ...r, item_id: idFor.get(r.item_id)! };
    if (ratingKeys.has(ratingKey(row))) continue;
    ratingKeys.add(ratingKey(row));
    episodeRatings.push({ ...row, user_id: userId });
  }

  // A current pick of a title being removed goes with it, so it doesn't hold its slot.
  const livePicks = (current.topPicks as Row[]).filter(live);
  const pickIds = new Set((current.topPicks as Row[]).map((p) => String(p.id)));
  const slots = new Set(livePicks.map((p) => `${String(p.month)}|${Number(p.position)}`));
  const picked = new Set(livePicks.map((p) => `${String(p.month)}|${String(p.item_id)}`));
  const topPicks: TopPickInsert[] = [];
  for (const p of parsed.topPicks) {
    if (!fileItem.has(p.item_id) || pickIds.has(p.id)) continue;
    const item_id = idFor.get(p.item_id)!;
    const slot = `${p.month}|${p.position}`;
    const pick = `${p.month}|${item_id}`;
    if (slots.has(slot) || picked.has(pick)) continue;
    slots.add(slot);
    picked.add(pick);
    pickIds.add(p.id);
    topPicks.push({ ...p, id: newId(), item_id, user_id: userId });
  }
  // Those removed titles' picks are only deleted last, so any that hold a
  // slot or title a new pick needs are cleared first (undo puts them back).
  const wanted = new Set(topPicks.flatMap((p) => [`s|${p.month}|${p.position}`, `i|${p.month}|${p.item_id}`]));
  const clearTopPicks = (current.topPicks as Row[])
    .filter((p) => !live(p) && (
      wanted.has(`s|${String(p.month)}|${Number(p.position)}`) || wanted.has(`i|${String(p.month)}|${String(p.item_id)}`)
    ))
    .map((p) => String(p.id));

  // 4. Notes: never drop text (see mergeNote). Unchanged notes aren't written.
  const notes: NoteWrite[] = [];
  for (const f of parsed.items) {
    const item_id = idFor.get(f.id)!;
    const previous = inserted.has(item_id) ? null : noteText(current.notes.get(item_id));
    const text = mergeNote(previous, f.notes);
    if (text && text !== previous) notes.push({ item_id, user_id: userId, notes: text, previous });
  }

  return {
    idFor, park, update, insert, remove, clearTopPicks,
    sessions, diaryEntries, episodeRatings, topPicks, notes,
    kept: claimed.size,
  };
}

/**
 * How to put the account back as it was if a restore fails part way. Every
 * step is safe to run whether or not the matching forward step happened:
 * deleting rows that were never added does nothing, and re-adding removed
 * rows skips any that are still there.
 *
 * Order: drop added child rows, put notes back, drop added titles, park every
 * title the restore touched, re-add removed titles (parked), then set every
 * touched title back to its snapshot, then re-add removed titles' child rows.
 */
export function planUndo(plan: RestorePlan, current: CurrentLibrary, userId: string): UndoPlan {
  const byId = new Map((current.items as Row[]).map((r) => [String(r.id), r]));
  const touched = [...new Set([...plan.park, ...plan.update].map((p) => p.id).concat(plan.remove))];
  const removed = new Set(plan.remove);
  const ofRemoved = (rows: unknown[]) => (rows as Row[]).filter((r) => removed.has(String(r.item_id)));

  const ratingGroups = new Map<string, { item_id: string; kind: string; keys: number[] }>();
  for (const r of plan.episodeRatings) {
    const k = `${r.item_id}|${r.kind}`;
    if (!ratingGroups.has(k)) ratingGroups.set(k, { item_id: r.item_id, kind: r.kind, keys: [] });
    ratingGroups.get(k)!.keys.push(r.key);
  }
  const added = new Set(plan.insert.map((i) => i.id));
  const keptNotes = plan.notes.filter((n) => !added.has(n.item_id));
  const snapshot = (id: string): Row => {
    const raw = byId.get(id)!;
    const out: Row = {};
    for (const k of Object.keys(ITEM_COLUMNS)) if (k !== "notes" && k in raw) out[k] = raw[k];
    return out;
  };

  return {
    deleteSessions: plan.sessions.map((s) => s.id),
    deleteDiaryEntries: plan.diaryEntries.map((d) => d.id),
    deleteEpisodeRatings: [...ratingGroups.values()],
    deleteTopPicks: plan.topPicks.map((p) => p.id),
    reinsertClearedPicks: (current.topPicks as Row[]).filter((p) => plan.clearTopPicks.includes(String(p.id))),
    putNotes: keptNotes.flatMap((n) => (n.previous ? [{ item_id: n.item_id, user_id: userId, notes: n.previous }] : [])),
    clearNotes: keptNotes.filter((n) => !n.previous).map((n) => n.item_id),
    deleteItems: plan.insert.map((i) => i.id),
    park: touched.map((id) => ({ id, patch: { external_id: parkedExternalId(id), is_favorite: false } })),
    reinsertItems: plan.remove.map((id) => ({
      ...byId.get(id)!, notes: null, external_id: parkedExternalId(id), is_favorite: false,
    })),
    restore: touched.map((id) => ({ id, patch: snapshot(id) })),
    reinsertChildren: {
      sessions: ofRemoved(current.sessions),
      diaryEntries: ofRemoved(current.diaryEntries),
      episodeRatings: ofRemoved(current.episodeRatings),
      topPicks: ofRemoved(current.topPicks),
      notes: noteRows(new Map([...current.notes].filter(([id]) => removed.has(id))), userId),
    },
  };
}
