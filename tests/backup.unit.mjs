import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildBackup,
  parseBackup,
  planRestore,
  watchSessionsToRestore,
  normalizeItem,
  normalizeWatchSession,
  cleanItems,
  isIsoDate,
  isTimestamp,
  noteText,
  notesToRestore,
  noteRows,
} from "../src/lib/backup.ts";
import { cleanNote } from "../src/lib/item-notes.ts";

const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const S1 = uuid(1);
const G1 = uuid(2);
const W1 = uuid(3);
const W0 = uuid(4);
const W9 = uuid(5);
const WG = uuid(6);
const GONE = uuid(7);
const OK = uuid(8);
const A = uuid(9);
const B = uuid(10);
const C = uuid(11);
const D = uuid(12);
const E = uuid(13);
const NOW = new Date("2026-12-24T00:00:00Z");
const STAMP = NOW.toISOString();

const series = { id: S1, user_id: "u", title: "Show", media_type: "series", external_id: "tv:1", status: "in_progress", progress: 3 };
const game = { id: G1, user_id: "u", title: "Game", media_type: "game", external_id: "620", status: "backlog" };
const session = (id, item_id, created_at, extra = {}) => ({
  id, item_id, user_id: "u", watched_on: "2026-11-01",
  episodes: [{ ordinal: 1, season: 1, number: 1, title: "Pilot" }],
  is_rewatch: false, progress_before: 0, progress_after: 1,
  status_before: "backlog", started_at_before: null, created_at, ...extra,
});
const T = "2026-11-01T10:00:00Z";
const strip = ({ user_id: _u, ...rest }) => rest;
const v2 = (items, watch_sessions = [], extra = {}) =>
  JSON.stringify({ format: "backlog-backup", version: 2, items, watch_sessions, ...extra });
const ITEM_KEYS = [
  "id", "media_type", "external_id", "title", "cover_url", "release_year", "genres", "meta",
  "status", "rating", "review", "created_at", "updated_at", "completed_at", "is_private",
  "started_at", "is_favorite", "progress", "hours_played", "notes", "pinned_at",
  "live_service", "current_thoughts",
].sort();
let n = 1000;
const seqId = () => uuid(++n);
const NONE = new Map();
const now = (sessions = [], notes = NONE) => ({ sessions, notes });

test("export includes items and dated watch history without user ids", () => {
  const backup = buildBackup([series, game], [session(W1, S1, T)], NONE, new Date("2026-12-07T00:00:00Z"));
  assert.equal(backup.format, "backlog-backup");
  assert.equal(backup.version, 2);
  assert.equal(backup.exported_at, "2026-12-07T00:00:00.000Z");
  assert.deepEqual(backup.items, [{ ...strip(series), notes: null }, { ...strip(game), notes: null }]);
  assert.equal(backup.watch_sessions.length, 1);
  assert.equal(backup.watch_sessions[0].watched_on, "2026-11-01");
  assert.ok(!("user_id" in backup.watch_sessions[0]));
});

test("a v2 backup round-trips through parse, with every column filled", () => {
  const backup = buildBackup([series], [session(W1, S1, T)], NONE);
  const parsed = parseBackup(JSON.stringify(backup), NOW);
  assert.equal(parsed.items.length, 1);
  assert.deepEqual(Object.keys(parsed.items[0]).sort(), ITEM_KEYS);
  assert.equal(parsed.items[0].title, "Show");
  assert.equal(parsed.items[0].progress, 3);
  assert.deepEqual(parsed.watchSessions, backup.watch_sessions);
});

test("missing keys get the table defaults, never undefined", () => {
  const item = normalizeItem(strip(game), STAMP);
  assert.deepEqual(
    { genres: item.genres, meta: item.meta, is_private: item.is_private, is_favorite: item.is_favorite,
      live_service: item.live_service, created_at: item.created_at, updated_at: item.updated_at,
      rating: item.rating, started_at: item.started_at, notes: item.notes },
    { genres: [], meta: {}, is_private: false, is_favorite: false, live_service: false,
      created_at: STAMP, updated_at: STAMP, rating: null, started_at: null, notes: null },
  );
  assert.ok(Object.values(item).every((v) => v !== undefined));
  // null in a not-null column with a default also becomes the default
  assert.deepEqual(normalizeItem({ ...strip(game), genres: null, status: null }, STAMP).genres, []);
  const s = normalizeWatchSession({ ...strip(session(W1, S1, T)), is_rewatch: undefined, created_at: undefined }, STAMP);
  assert.equal(s.is_rewatch, false);
  assert.equal(s.created_at, STAMP);
});

test("columns Postgres would refuse drop the row; unknown columns are left out", () => {
  const base = strip(game);
  const refused = {
    "rating 7": { rating: 7 },
    "rating 0": { rating: 0 },
    "null external_id": { external_id: null },
    "missing title": { title: undefined },
    'media_type "book"': { media_type: "book" },
    "status paused": { status: "paused" },
    "bad started_at": { started_at: "2026-02-30" },
    "progress -1": { progress: -1 },
    "progress 2^31": { progress: 2 ** 31 },
    "hours_played 1e9": { hours_played: 1e9 },
    "hours_played -1": { hours_played: -1 },
    "release_year 1.5": { release_year: 1.5 },
    "genres not text": { genres: [1] },
    "meta array": { meta: [] },
    "NUL in title": { title: "a\u0000b" },
    "lone surrogate in notes": { notes: "\ud800" },
    "NUL in meta": { meta: { a: "x\u0000" } },
    "is_private string": { is_private: "yes" },
    "completed_at Feb 30": { completed_at: "2026-02-30T10:00:00Z" },
    "pinned_at year 0": { pinned_at: "0000-01-01T00:00:00Z" },
    "non-uuid id": { id: "legacy-1" },
  };
  for (const [name, change] of Object.entries(refused)) {
    assert.equal(normalizeItem({ ...base, ...change }, STAMP), null, name);
  }
  const kept = normalizeItem({ ...base, user_id: "someone", owner: "x", rating: 4.25, hours_played: 12.34 }, STAMP);
  assert.deepEqual(Object.keys(kept).sort(), ITEM_KEYS, "user_id and unknown keys dropped");
  assert.equal(kept.rating, 4.3);
  assert.equal(kept.hours_played, 12.3);
  assert.equal(normalizeItem({ ...base, hours_played: 99999.9 }, STAMP).hours_played, 99999.9);
});

test("duplicates by id or by media type and external id keep the first", () => {
  const items = cleanItems([
    strip(series),
    { ...strip(series), title: "Same id" },
    { ...strip(series), id: A, title: "Same title id" },
    { ...strip(series), id: B, media_type: "anime", title: "Other section" },
    strip(game),
  ], STAMP);
  assert.deepEqual(items.map((i) => i.title), ["Show", "Other section", "Game"]);
});

test("only one favourite per section survives; the titles all stay", () => {
  const items = cleanItems([
    { ...strip(game), is_favorite: true },
    { ...strip(game), id: A, external_id: "2", is_favorite: true },
    { ...strip(series), is_favorite: true },
  ], STAMP);
  assert.deepEqual(items.map((i) => i.is_favorite), [true, false, true]);
});

test("old array backups still import, with no watch history of their own", () => {
  const parsed = parseBackup(JSON.stringify([strip(series), { nope: true }]), NOW);
  assert.equal(parsed.items.length, 1);
  assert.equal(parsed.watchSessions, null);
});

test("version: numeric strings count, missing means 2, newer and junk are refused", () => {
  for (const version of [2, "2", " 2 ", 1, "1", undefined, null]) {
    const r = parseBackup(v2([strip(series)], [], { version }), NOW);
    assert.ok(!("error" in r), `version ${JSON.stringify(version)}`);
    assert.equal(r.items.length, 1);
  }
  const missing = JSON.parse(v2([strip(series)], [session(W1, S1, T)]));
  delete missing.version;
  assert.equal(parseBackup(JSON.stringify(missing), NOW).watchSessions.length, 1);
  assert.match(parseBackup(v2([], [], { version: 3 })).error, /newer/);
  assert.match(parseBackup(v2([], [], { version: "3" })).error, /newer/);
  for (const version of ["two", 0, -1, 1.5, true, {}]) {
    assert.match(parseBackup(v2([], [], { version })).error, /doesn't look like/, String(version));
  }
});

test("rejects unreadable and foreign files", () => {
  assert.ok("error" in parseBackup("{"));
  assert.ok("error" in parseBackup(JSON.stringify({ items: [] })));
  assert.ok("error" in parseBackup(JSON.stringify(null)));
});

test("drops malformed watch sessions", () => {
  const bad = [
    session(A, S1, T, { watched_on: "2026-99-99" }),
    session(B, S1, T, { episodes: [] }),
    session("not-a-uuid", S1, T),
    session(A, S1, T, { status_before: "paused" }),
    session(A, S1, "yesterday"),
    session(A, S1, "2026-02-30T10:00:00Z"),
    session(A, S1, "0000-01-01T10:00:00Z"),
    session(A, S1, T, { progress_after: 2 ** 31 }),
    session(C, S1, T, { progress_before: 2, progress_after: 1 }),
    session(D, S1, T, { episodes: [{ ordinal: 0, number: 1 }] }),
    session(E, S1, T, { is_rewatch: "no" }),
    session(E, S1, T, { started_at_before: "2026-02-30" }),
    session(E, S1, T, { progress_before: undefined }),
  ];
  const good = strip(session(OK, S1, T));
  const parsed = parseBackup(v2([series], [...bad, { ...good, user_id: "x", extra: 1 }]), NOW);
  assert.deepEqual(parsed.watchSessions, [good]);
});

test("episodes keep only the four known keys", () => {
  const s = normalizeWatchSession(strip(session(OK, S1, T, { episodes: [{ ordinal: 2, number: 2, junk: "\u0000" }] })), STAMP);
  assert.deepEqual(s.episodes, [{ ordinal: 2, season: null, number: 2, title: null }]);
});

test("timestamps need a real day, a non-zero year and a real clock time", () => {
  for (const t of [T, "2026-11-01 10:00:00+00", "2026-11-01T10:00:00.123456+00:00", "2024-02-29T23:59:59Z", "2026-11-01T10:00"])
    assert.ok(isTimestamp(t), t);
  for (const t of ["2026-02-30T10:00:00Z", "0000-01-01T00:00:00Z", "2026-11-01T24:00:00Z", "2026-11-01T10:60:00Z", "2026-11-01", "2026-11-01Tnoon", null])
    assert.ok(!isTimestamp(t), String(t));
});

test("watch dates must be real calendar days", () => {
  assert.ok(isIsoDate("2024-02-29"));
  for (const d of ["2026-02-30", "2026-13-01", "2026-1-1", "0000-01-01", "", null]) assert.ok(!isIsoDate(d));
});

test("restore keeps current history for returning titles and merges the backup's", () => {
  const items = cleanItems([strip(series), strip(game)], STAMP);
  const current = [
    strip(session(W1, S1, "2026-11-02T00:00:00Z", { watched_on: "2026-11-02" })),
    strip(session(W9, GONE, "2026-11-03T00:00:00Z")),
  ];
  const fromBackup = [
    strip(session(W0, S1, "2026-11-01T00:00:00Z")),
    strip(session(W1, S1, "2026-11-02T00:00:00Z", { watched_on: "2026-10-30" })),
    strip(session(WG, G1, "2026-11-01T00:00:00Z")),
  ];
  const restored = watchSessionsToRestore(items, fromBackup, current);
  assert.deepEqual(restored.map((s) => s.id), [W0, W1]);
  assert.equal(restored[1].watched_on, "2026-10-30", "backup wins on the same id");
});

test("restoring an old backup keeps the current history instead of deleting it", () => {
  const parsed = parseBackup(JSON.stringify([strip(series)]), NOW);
  const current = [session(W1, S1, "2026-11-02T00:00:00Z")];
  const plan = planRestore(parsed, now(current), "me", seqId, NOW);
  assert.equal(plan.sessions.length, 1);
  assert.equal(plan.sessions[0].watched_on, "2026-11-01");
  assert.equal(plan.sessions[0].item_id, plan.items[0].id, "kept session follows its title's new id");
  assert.notEqual(plan.sessions[0].id, W1);
});

test("planRestore gives every row a fresh id and sessions follow their item", () => {
  const parsed = parseBackup(v2(
    [strip(series), { ...strip(series), id: A, external_id: "tv:2", title: "Show 2" }, strip(game)],
    [strip(session(W0, S1, T)), strip(session(W1, A, T)), strip(session(WG, G1, T))],
  ), NOW);
  const plan = planRestore(parsed, now(), "me", seqId, NOW);
  const oldIds = new Set([S1, A, G1, W0, W1, WG]);
  const allIds = [...plan.items, ...plan.sessions].map((r) => r.id);
  assert.equal(new Set(allIds).size, allIds.length, "ids unique");
  assert.ok(allIds.every((id) => !oldIds.has(id)), "no id from the file is reused");
  assert.ok([...plan.items, ...plan.sessions].every((r) => r.user_id === "me"));
  const byTitle = Object.fromEntries(plan.items.map((i) => [i.title, i.id]));
  assert.deepEqual(plan.sessions.map((s) => s.item_id), [byTitle.Show, byTitle["Show 2"]],
    "game session dropped; each series session points at its own title's new id");
});

test("a file from another account gets fresh ids and the current user", () => {
  const theirs = { ...series, user_id: uuid(500) };
  const parsed = parseBackup(v2([theirs], [{ ...session(W1, S1, T), user_id: uuid(500) }]), NOW);
  const plan = planRestore(parsed, now(), uuid(600), seqId, NOW);
  assert.notEqual(plan.items[0].id, S1);
  assert.equal(plan.items[0].user_id, uuid(600));
  assert.equal(plan.sessions[0].user_id, uuid(600));
  assert.equal(plan.sessions[0].item_id, plan.items[0].id);
});

test("planRestore uses crypto.randomUUID by default", () => {
  const plan = planRestore(parseBackup(v2([strip(series)]), NOW), now(), "me");
  assert.match(plan.items[0].id, /^[0-9a-f-]{36}$/);
  assert.notEqual(plan.items[0].id, S1);
});

/* ---------- private notes ---------- */

test("export puts each title's note on its item, from item_notes, never items.notes", () => {
  const notes = new Map([[S1, "Ask about the tower."]]);
  const backup = buildBackup(
    [{ ...series, notes: null, notes_loaded: true }, { ...game, notes: "stale column text" }],
    [], notes, NOW,
  );
  assert.equal(backup.items[0].notes, "Ask about the tower.");
  assert.equal(backup.items[1].notes, null, "only item_notes counts; the items column is always empty");
  assert.ok(backup.items.every((i) => !("notes_loaded" in i) && !("user_id" in i)));
});

test("restore writes the file's notes to item_notes under the fresh ids, items.notes null", () => {
  const parsed = parseBackup(v2(
    [{ ...strip(series), notes: "  Watch with Sam.  " }, { ...strip(game), notes: "Bring a torch." }],
  ), NOW);
  const plan = planRestore(parsed, now([], new Map([[S1, "Older text."]])), "me", seqId, NOW);
  assert.ok(plan.items.every((i) => i.notes === null), "items.notes is always sent as null");
  const byTitle = Object.fromEntries(plan.items.map((i) => [i.title, i.id]));
  assert.deepEqual(plan.notes, [
    { item_id: byTitle.Show, user_id: "me", notes: "Watch with Sam." },
    { item_id: byTitle.Game, user_id: "me", notes: "Bring a torch." },
  ], "file wins, trimmed, remapped to the new ids");
  assert.ok(plan.notes.every((r) => r.item_id !== S1 && r.item_id !== G1));
});

test("a title the file has no note for keeps its current note", () => {
  const parsed = parseBackup(v2([strip(series), { ...strip(game), notes: null }]), NOW);
  const current = new Map([[S1, "Kept."], [G1, "Also kept."], [GONE, "Not in the file."]]);
  const plan = planRestore(parsed, now([], current), "me", seqId, NOW);
  const byTitle = Object.fromEntries(plan.items.map((i) => [i.title, i.id]));
  assert.deepEqual(
    plan.notes.map((r) => [r.item_id, r.notes]),
    [[byTitle.Show, "Kept."], [byTitle.Game, "Also kept."]],
    "a note for a title not in the file is not restored",
  );
});

test("blank notes are dropped, from the file and from current", () => {
  const parsed = parseBackup(v2([
    { ...strip(series), notes: "   \n\t " },
    { ...strip(game), notes: "" },
    { ...strip(series), id: A, external_id: "tv:2", notes: "  " },
  ]), NOW);
  const plan = planRestore(parsed, now([], new Map([[S1, "Current."], [A, "  "]])), "me", seqId, NOW);
  const byId = new Map(plan.items.map((i) => [i.external_id, i.id]));
  assert.deepEqual(plan.notes, [{ item_id: byId.get("tv:1"), user_id: "me", notes: "Current." }],
    "a blank note in the file falls back to the current one; blank everywhere means no row");
  assert.ok(plan.notes.every((r) => /\S/.test(r.notes)), "item_notes refuses blank notes");
});

test("an old array backup with notes restores them", () => {
  const parsed = parseBackup(JSON.stringify([{ ...strip(series), notes: "From v1." }, strip(game)]), NOW);
  assert.equal(parsed.watchSessions, null);
  const plan = planRestore(parsed, now(), "me", seqId, NOW);
  assert.equal(plan.notes.length, 1);
  assert.equal(plan.notes[0].notes, "From v1.");
  assert.equal(plan.notes[0].item_id, plan.items.find((i) => i.title === "Show").id);
});

test("notes round-trip through export and restore", () => {
  const backup = buildBackup([series, game], [], new Map([[G1, "Round trip."]]), NOW);
  const plan = planRestore(parseBackup(JSON.stringify(backup), NOW), now(), "me", seqId, NOW);
  assert.deepEqual(plan.notes.map((r) => r.notes), ["Round trip."]);
  assert.equal(plan.notes[0].item_id, plan.items.find((i) => i.title === "Game").id);
});

test("a note Postgres would refuse drops its title rather than failing the batch", () => {
  const parsed = parseBackup(v2([{ ...strip(series), notes: "a\u0000b" }, strip(game)]), NOW);
  assert.deepEqual(parsed.items.map((i) => i.title), ["Game"]);
});

test("rollback note rows keep the snapshot's own item ids and skip blanks", () => {
  assert.deepEqual(noteRows(new Map([[S1, "One."], [G1, " "]]), "me"), [{ item_id: S1, user_id: "me", notes: "One." }]);
  assert.deepEqual(notesToRestore([], new Map([[S1, "x"]])), new Map());
});

test("the note rule matches item-notes' cleanNote", () => {
  for (const v of ["x", "  x  ", "", "   ", "\n", null, undefined, "a\nb"]) assert.equal(noteText(v), cleanNote(v), JSON.stringify(v));
});
