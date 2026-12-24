import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildBackup,
  parseBackup,
  planRestore,
  planUndo,
  parkedExternalId,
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
/** The account as the database returns it. */
const lib = (items = [], more = {}) => ({
  items: items.map((i) => ({ user_id: "me", is_favorite: false, ...i })),
  sessions: [], notes: NONE, diaryEntries: [], episodeRatings: [], topPicks: [], ...more,
});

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
  assert.deepEqual(parsed.watchSessions, [], "no array in the file means nothing in the file");
  assert.deepEqual([parsed.diaryEntries, parsed.episodeRatings, parsed.topPicks], [[], [], []]);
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

/* ---------- restore in place ---------- */

/**
 * A stand-in items table that enforces what Postgres would: the
 * (user_id, media_type, external_id) unique key and one_favorite_per_section.
 * Throws on the first write that would break either.
 */
function table(rows) {
  const t = new Map(rows.map((r) => [r.id, { ...r }]));
  const check = (what) => {
    const keys = new Set();
    const favs = new Set();
    for (const r of t.values()) {
      const key = `${r.media_type}|${r.external_id}`;
      assert.ok(!keys.has(key), `${what}: unique key ${key} broken`);
      keys.add(key);
      if (r.is_favorite) {
        assert.ok(!favs.has(r.media_type), `${what}: two ${r.media_type} favourites`);
        favs.add(r.media_type);
      }
    }
  };
  return {
    rows: t,
    patch(list) { for (const { id, patch } of list) { if (t.has(id)) Object.assign(t.get(id), patch); check(`update ${id}`); } },
    insert(list, skipExisting = false) { for (const r of list) { if (t.has(r.id) && skipExisting) continue; assert.ok(!t.has(r.id)); t.set(r.id, { ...r }); check(`insert ${r.id}`); } },
    remove(ids) { for (const id of ids) t.delete(id); },
  };
}
/** Runs a plan's item writes in the same order as importBacklog. */
function applyItems(plan, db, { reverseUpdates = false } = {}) {
  db.patch(plan.park);
  db.patch(reverseUpdates ? [...plan.update].reverse() : plan.update);
  db.insert(plan.insert);
  db.remove(plan.remove);
}
const pick = (r) => ({ media_type: r.media_type, external_id: r.external_id, is_favorite: !!r.is_favorite, title: r.title });

test("a title whose id is one of mine is updated in place and keeps its id", () => {
  const parsed = parseBackup(v2([{ ...strip(series), title: "Show (restored)" }]), NOW);
  const plan = planRestore(parsed, lib([series]), "me", seqId, NOW);
  assert.deepEqual(plan.insert, []);
  assert.deepEqual(plan.remove, []);
  assert.deepEqual(plan.park, []);
  assert.deepEqual(plan.update, [{ id: S1, patch: { title: "Show (restored)" } }], "only what changed is written");
  assert.equal(plan.idFor.get(S1), S1);
  assert.equal(plan.kept, 1);
});

test("restoring the library as it is writes nothing", () => {
  const backup = buildBackup([series, game], [session(W1, S1, T)], NONE, NOW);
  const current = lib([series, game], { sessions: [session(W1, S1, T)] });
  const plan = planRestore(parseBackup(JSON.stringify(backup), NOW), current, "me", seqId, NOW);
  assert.deepEqual([plan.park, plan.update, plan.insert, plan.remove, plan.sessions, plan.notes], [[], [], [], [], [], []]);
});

test("a file from another account matches by media type and external id, never by its ids", () => {
  const theirs = { ...series, id: uuid(500), user_id: uuid(501) };
  const parsed = parseBackup(v2([theirs], [{ ...session(W1, uuid(500), T), user_id: uuid(501) }]), NOW);
  const plan = planRestore(parsed, lib([{ ...series, id: A }]), uuid(600), seqId, NOW);
  assert.equal(plan.idFor.get(uuid(500)), A, "matched to my own title by key");
  assert.deepEqual(plan.insert, []);
  assert.deepEqual(plan.remove, []);
  assert.equal(plan.sessions.length, 1);
  assert.equal(plan.sessions[0].item_id, A, "its history follows to my title");
  assert.equal(plan.sessions[0].user_id, uuid(600));
  assert.notEqual(plan.sessions[0].id, W1, "their row ids are never reused");
});

test("an id that isn't one of mine is never trusted, even if it is a real title elsewhere", () => {
  const parsed = parseBackup(v2([{ ...strip(series), id: uuid(700), external_id: "tv:new" }]), NOW);
  const plan = planRestore(parsed, lib([]), "me", seqId, NOW);
  assert.equal(plan.insert.length, 1);
  assert.notEqual(plan.insert[0].id, uuid(700), "new titles get fresh ids");
  assert.equal(plan.insert[0].user_id, "me");
  assert.equal(plan.insert[0].notes, null);
});

test("titles not in the file are removed, last; new ones are added", () => {
  const parsed = parseBackup(v2([strip(series), { ...strip(game), id: A, external_id: "999" }]), NOW);
  const plan = planRestore(parsed, lib([series, game]), "me", seqId, NOW);
  assert.deepEqual(plan.remove, [G1]);
  assert.deepEqual(plan.insert.map((i) => i.external_id), ["999"]);
  assert.equal(plan.kept, 1);
});

test("planRestore uses crypto.randomUUID by default", () => {
  const plan = planRestore(parseBackup(v2([strip(series)]), NOW), lib([]), "me");
  assert.match(plan.insert[0].id, /^[0-9a-f-]{36}$/);
  assert.notEqual(plan.insert[0].id, S1);
});

test("two titles that swap external ids never collide, in either update order", () => {
  const one = { ...series, id: A, external_id: "tv:1", title: "One" };
  const two = { ...series, id: B, external_id: "tv:2", title: "Two" };
  const parsed = parseBackup(v2([{ ...strip(one), external_id: "tv:2" }, { ...strip(two), external_id: "tv:1" }]), NOW);
  for (const reverseUpdates of [false, true]) {
    const plan = planRestore(parsed, lib([one, two]), "me", seqId, NOW);
    assert.deepEqual(plan.park.map((p) => p.id).sort(), [A, B]);
    assert.equal(plan.park[0].patch.external_id, parkedExternalId(plan.park[0].id));
    const db = table(lib([one, two]).items);
    applyItems(plan, db, { reverseUpdates });
    assert.equal(db.rows.get(A).external_id, "tv:2");
    assert.equal(db.rows.get(B).external_id, "tv:1");
  }
});

test("an id match that takes another title's key frees it first; that title goes", () => {
  const a = { ...series, id: A, external_id: "tv:1" };
  const b = { ...series, id: B, external_id: "tv:2" };
  const parsed = parseBackup(v2([{ ...strip(a), external_id: "tv:2" }, { ...strip(game), id: C }]), NOW);
  const plan = planRestore(parsed, lib([a, b]), "me", seqId, NOW);
  assert.deepEqual(plan.remove, [B]);
  assert.ok(plan.park.some((p) => p.id === B), "the title being removed gives up tv:2 before A takes it");
  const db = table(lib([a, b]).items);
  applyItems(plan, db);
  assert.deepEqual([...db.rows.values()].map((r) => r.external_id).sort(), ["620", "tv:2"]);
});

test("a new title can take the key a kept title gives up", () => {
  const a = { ...series, id: A, external_id: "tv:1" };
  const parsed = parseBackup(v2([{ ...strip(a), external_id: "tv:9" }, { ...strip(series), id: uuid(800), external_id: "tv:1", title: "New" }]), NOW);
  const plan = planRestore(parsed, lib([a]), "me", seqId, NOW);
  assert.equal(plan.idFor.get(A), A, "id wins over key");
  assert.equal(plan.insert.length, 1);
  const db = table(lib([a]).items);
  applyItems(plan, db);
  assert.equal(db.rows.size, 2);
});

test("favourites move between titles without two in a section at once", () => {
  const favGame = { ...game, is_favorite: true };
  const otherGame = { ...game, id: A, external_id: "700", title: "Other" };
  const favMovie = { id: B, title: "Film", media_type: "movie", external_id: "tt1", status: "completed", is_favorite: true };
  const goneFav = { ...series, is_favorite: true };
  const current = [favGame, otherGame, favMovie, goneFav];
  const parsed = parseBackup(v2([
    { ...strip(favGame), is_favorite: false },
    { ...strip(otherGame), is_favorite: true },
    strip(favMovie),
    { ...strip(series), id: uuid(801), external_id: "tv:new", is_favorite: true },
  ]), NOW);
  for (const reverseUpdates of [false, true]) {
    const plan = planRestore(parsed, lib(current), "me", seqId, NOW);
    assert.ok(!plan.park.some((p) => p.id === B), "a favourite that stays is left alone");
    assert.ok(plan.park.some((p) => p.id === S1), "a favourite being removed is cleared first");
    const db = table(lib(current).items);
    applyItems(plan, db, { reverseUpdates });
    const favourites = [...db.rows.values()].filter((r) => r.is_favorite).map((r) => r.title).sort();
    assert.deepEqual(favourites, ["Film", "Other", "Show"]);
  }
});

test("watch history: current rows stay, the file's missing ones are added under the right title", () => {
  const current = lib([series, game], { sessions: [session(W1, S1, T)] });
  const parsed = parseBackup(v2([strip(series), strip(game)], [
    strip(session(W1, S1, T, { watched_on: "2026-10-30" })), // same id: already here, current wins
    strip(session(W0, S1, T)), // same watch, another id (an earlier restore): already here
    strip(session(W9, S1, "2026-11-05T10:00:00Z", { watched_on: "2026-11-05" })), // missing: added
    strip(session(WG, G1, T)), // a game has no episode history
    strip(session(OK, GONE, T)), // its title isn't in the file
  ]), NOW);
  const plan = planRestore(parsed, current, "me", seqId, NOW);
  assert.equal(plan.sessions.length, 1);
  assert.equal(plan.sessions[0].watched_on, "2026-11-05");
  assert.equal(plan.sessions[0].item_id, S1);
  assert.ok(![W1, W0, W9].includes(plan.sessions[0].id), "a fresh id");
});

const diary = (id, item_id, extra = {}) => ({
  id, item_id, user_id: "u", logged_on: "2026-11-02", minutes: 90, rating: 4.5, note: "Good.",
  is_rewatch: false, finished: false, created_at: T, ...extra,
});
const rating = (item_id, kind, key, extra = {}) => ({ item_id, user_id: "u", kind, key, rating: 4, note: null, updated_at: T, ...extra });
const topPick = (id, item_id, month, position) => ({ id, item_id, user_id: "u", month, position, created_at: T });

test("diary entries: current rows stay, duplicates by id or content are skipped, the rest added", () => {
  const current = lib([series, game], { diaryEntries: [diary(D, G1)] });
  const parsed = parseBackup(v2([strip(series), strip(game)], [], { diary_entries: [
    strip(diary(D, G1, { note: "Edited in the file." })),
    strip(diary(E, G1, { created_at: "2026-11-01T10:00:00.000+00:00" })), // same entry written another way
    strip(diary(OK, G1, { logged_on: "2026-11-03" })),
    strip(diary(A, S1)),
    strip(diary(B, GONE)),
  ] }), NOW);
  const plan = planRestore(parsed, current, "me", seqId, NOW);
  assert.deepEqual(plan.diaryEntries.map((d) => [d.item_id, d.logged_on]), [[G1, "2026-11-03"], [S1, "2026-11-02"]]);
  assert.ok(plan.diaryEntries.every((d) => d.user_id === "me" && ![OK, A].includes(d.id)));
});

test("episode ratings: the current rating wins on (title, kind, key); new keys are added; only for series and anime", () => {
  const current = lib([series, game], { episodeRatings: [rating(S1, "episode", 3)] });
  const parsed = parseBackup(v2([strip(series), strip(game)], [], { episode_ratings: [
    strip(rating(S1, "episode", 3, { rating: 1 })),
    strip(rating(S1, "season", 3)),
    strip(rating(S1, "season", 3, { rating: 2 })), // a second copy in the file: first wins
    strip(rating(G1, "episode", 1)),
  ] }), NOW);
  const plan = planRestore(parsed, current, "me", seqId, NOW);
  assert.deepEqual(plan.episodeRatings, [{ item_id: S1, kind: "season", key: 3, rating: 4, note: null, updated_at: T, user_id: "me" }]);
});

test("top picks: the current pick wins a month's slot or title; a removed title's pick frees its slot", () => {
  const leaving = { ...series, id: C, external_id: "tv:leaving" };
  const current = lib([series, game, leaving], { topPicks: [topPick(D, S1, "2026-12", 1), topPick(E, C, "2026-11", 2)] });
  const parsed = parseBackup(v2([strip(series), strip(game)], [], { top_picks: [
    strip(topPick(D, S1, "2026-12", 1)), // already here
    strip(topPick(A, G1, "2026-12", 1)), // slot taken
    strip(topPick(B, S1, "2026-12", 3)), // title already picked that month
    strip(topPick(OK, G1, "2026-11", 2)), // slot held by a title being removed
    strip(topPick(W1, G1, "2026-10", 1)),
  ] }), NOW);
  const plan = planRestore(parsed, current, "me", seqId, NOW);
  assert.deepEqual(plan.topPicks.map((p) => [p.item_id, p.month, p.position]), [[G1, "2026-11", 2], [G1, "2026-10", 1]]);
  assert.ok(plan.topPicks.every((p) => p.user_id === "me" && ![OK, W1].includes(p.id)));
});

test("diary, rating and top pick rows Postgres would refuse are dropped", () => {
  const parsed = parseBackup(v2([strip(series)], [], {
    diary_entries: [strip(diary(A, S1, { minutes: 0 })), strip(diary(B, S1, { rating: 4.3 })), strip(diary(C, S1, { note: "x".repeat(2001) })), { ...strip(diary(D, S1)), id: "nope" }, strip(diary(E, S1, { minutes: null, rating: null, note: null }))],
    episode_ratings: [strip(rating(S1, "episode", 1, { rating: null, note: null })), strip(rating(S1, "arc", 1)), strip(rating(S1, "episode", 100001)), strip(rating(S1, "episode", 2, { rating: null, note: "Fine." }))],
    top_picks: [strip(topPick(A, S1, "2026-13", 1)), strip(topPick(B, S1, "2026-12", 6)), strip(topPick(C, S1, "2026-12", 5))],
  }), NOW);
  assert.deepEqual(parsed.diaryEntries.map((d) => d.id), [E]);
  assert.deepEqual(parsed.episodeRatings.map((r) => r.key), [2]);
  assert.deepEqual(parsed.topPicks.map((p) => p.id), [C]);
  assert.deepEqual(Object.keys(parsed.diaryEntries[0]).sort(), ["created_at", "finished", "id", "is_rewatch", "item_id", "logged_on", "minutes", "note", "rating"]);
});

test("an older file without diary, ratings or picks leaves all of them where they are", () => {
  const current = lib([series], {
    sessions: [session(W1, S1, T)], diaryEntries: [diary(D, S1)],
    episodeRatings: [rating(S1, "episode", 1)], topPicks: [topPick(E, S1, "2026-12", 1)],
    notes: new Map([[S1, "Mine."]]),
  });
  for (const file of [JSON.stringify([strip(series)]), v2([strip(series)])]) {
    const plan = planRestore(parseBackup(file, NOW), current, "me", seqId, NOW);
    assert.deepEqual([plan.remove, plan.sessions, plan.diaryEntries, plan.episodeRatings, plan.topPicks, plan.notes], [[], [], [], [], [], []]);
  }
});

test("export carries diary, episode ratings and top picks without user ids, and they round-trip", () => {
  const backup = buildBackup([series, game], [], NONE, NOW, {
    diaryEntries: [diary(D, G1)], episodeRatings: [rating(S1, "episode", 2)], topPicks: [topPick(E, G1, "2026-12", 1)],
  });
  for (const rows of [backup.diary_entries, backup.episode_ratings, backup.top_picks]) {
    assert.equal(rows.length, 1);
    assert.ok(!("user_id" in rows[0]));
  }
  const parsed = parseBackup(JSON.stringify(backup), NOW);
  assert.deepEqual(parsed.diaryEntries, backup.diary_entries);
  assert.deepEqual(parsed.episodeRatings, backup.episode_ratings);
  assert.deepEqual(parsed.topPicks, backup.top_picks);
  // On an empty account they rebuild under the new titles.
  const plan = planRestore(parsed, lib([]), "me", seqId, NOW);
  const byTitle = Object.fromEntries(plan.insert.map((i) => [i.title, i.id]));
  assert.equal(plan.diaryEntries[0].item_id, byTitle.Game);
  assert.equal(plan.episodeRatings[0].item_id, byTitle.Show);
  assert.equal(plan.topPicks[0].item_id, byTitle.Game);
});

test("restoring the same file twice adds nothing the second time", () => {
  const file = v2([strip(series)], [strip(session(W1, S1, T))], {
    diary_entries: [strip(diary(D, S1))], episode_ratings: [strip(rating(S1, "season", 1))], top_picks: [strip(topPick(E, S1, "2026-12", 1))],
  });
  const first = planRestore(parseBackup(file, NOW), lib([]), "me", seqId, NOW);
  const after = lib(first.insert, {
    sessions: first.sessions, diaryEntries: first.diaryEntries, episodeRatings: first.episodeRatings, topPicks: first.topPicks,
  });
  const again = planRestore(parseBackup(file, NOW), after, "me", seqId, NOW);
  assert.deepEqual([again.insert, again.remove, again.sessions, again.diaryEntries, again.episodeRatings, again.topPicks], [[], [], [], [], [], []]);
});

test("undo puts every title back as it was, without breaking a unique key on the way", () => {
  const one = { ...series, id: A, external_id: "tv:1", title: "One", is_favorite: true };
  const two = { ...series, id: B, external_id: "tv:2", title: "Two" };
  const gone = { ...game, is_favorite: true };
  const current = lib([one, two, gone], {
    sessions: [session(W1, G1, T)], diaryEntries: [diary(D, G1)], topPicks: [topPick(E, G1, "2026-12", 1)],
    notes: new Map([[A, "Old A."], [G1, "Game note."]]),
  });
  const parsed = parseBackup(v2([
    { ...strip(one), external_id: "tv:2", is_favorite: false, notes: "New A." },
    { ...strip(two), external_id: "tv:1", is_favorite: true, notes: "New B." },
    { ...strip(game), id: uuid(900), external_id: "620", is_favorite: true, title: "Game again" },
  ], [strip(session(W9, A, T))]), NOW);
  const plan = planRestore(parsed, current, "me", seqId, NOW);
  assert.deepEqual(plan.remove, [], "the game matches by key, so it stays");

  const removing = { ...plan, remove: [B] }; // force a removal too, as if the file lacked Two
  for (const p of [plan, removing]) {
    const db = table(current.items);
    applyItems(p, db);
    const undo = planUndo(p, current, "me");
    db.remove(undo.deleteItems);
    db.patch(undo.park);
    db.insert(undo.reinsertItems, true);
    db.patch(undo.restore);
    assert.deepEqual([...db.rows.values()].map(pick).sort((x, y) => x.title.localeCompare(y.title)),
      current.items.map(pick).sort((x, y) => x.title.localeCompare(y.title)));
  }
  const undo = planUndo(plan, current, "me");
  assert.deepEqual(undo.deleteSessions, plan.sessions.map((s) => s.id));
  assert.deepEqual(undo.putNotes, [{ item_id: A, user_id: "me", notes: "Old A." }]);
  assert.deepEqual(undo.clearNotes, [B], "a note that didn't exist before is removed");
  const undoRemoving = planUndo({ ...plan, remove: [G1] }, current, "me");
  assert.equal(undoRemoving.reinsertChildren.sessions.length, 1, "a removed title's history comes back");
  assert.equal(undoRemoving.reinsertChildren.diaryEntries.length, 1);
  assert.equal(undoRemoving.reinsertChildren.topPicks.length, 1);
  assert.deepEqual(undoRemoving.reinsertChildren.notes, [{ item_id: G1, user_id: "me", notes: "Game note." }]);
  assert.equal(undoRemoving.reinsertItems[0].notes, null);
});

test("an older file never blanks or resets what a kept title has; new titles still get defaults", () => {
  const full = {
    ...series, status: "completed", is_favorite: true, is_private: false, progress: 12, hours_played: 40.5,
    current_thoughts: "Slow start.", pinned_at: "2026-12-01T00:00:00+00:00", live_service: true,
    created_at: "2024-01-01T00:00:00+00:00", updated_at: "2026-12-20T00:00:00+00:00",
  };
  // A v1 file and a v2 file, each with only the oldest columns.
  const old = { id: S1, title: "Show", media_type: "series", external_id: "tv:1", status: "completed", rating: 4 };
  const fresh = { id: A, title: "New", media_type: "movie", external_id: "tt9", status: "backlog" };
  for (const text of [JSON.stringify([old, fresh]), v2([old, fresh])]) {
    const plan = planRestore(parseBackup(text, NOW), lib([full]), "me", seqId, NOW);
    assert.deepEqual(plan.update, [{ id: S1, patch: { rating: 4 } }], "only the column the file has and that differs");
    assert.deepEqual(plan.park, [], "the favourite stays put");
    assert.equal(plan.insert[0].created_at, STAMP, "an insert still gets every column");
    assert.equal(plan.insert[0].is_private, false);
  }
  // Even a full file never moves created_at.
  const plan = planRestore(parseBackup(v2([{ ...strip(full), created_at: "2020-01-01T00:00:00Z" }]), NOW), lib([full]), "me", seqId, NOW);
  assert.deepEqual(plan.update, []);
});

test("a title missing the favourite flag keeps it only if the file names no favourite in that section", () => {
  const mine = { ...series, is_favorite: true };
  const other = { ...series, id: B, external_id: "tv:2", is_favorite: false };
  const parsed = parseBackup(v2([
    { id: S1, title: "Show", media_type: "series", external_id: "tv:1", status: "backlog" },
    { ...strip(other), is_favorite: true },
  ]), NOW);
  const plan = planRestore(parsed, lib([mine, other]), "me", seqId, NOW);
  const db = table(lib([mine, other]).items);
  applyItems(plan, db);
  assert.deepEqual([...db.rows.values()].map((r) => [r.id, !!r.is_favorite]), [[S1, false], [B, true]]);
});

test("must be refused: restoring a file never makes a private title public", () => {
  const hidden = { ...series, is_private: true };
  const hiddenToo = { ...game, is_private: true };
  const parsed = parseBackup(v2([
    { ...strip(hidden), is_private: false },
    { id: G1, title: "Game", media_type: "game", external_id: "620", status: "backlog" }, // no is_private key
    { ...strip(series), id: A, external_id: "tv:2", is_private: true },
  ]), NOW);
  const current = lib([hidden, hiddenToo, { ...series, id: A, external_id: "tv:2", is_private: false }]);
  const plan = planRestore(parsed, current, "me", seqId, NOW);
  assert.ok(plan.update.every((u) => u.patch.is_private !== false), "never unhidden");
  assert.deepEqual(plan.update, [{ id: A, patch: { is_private: true } }], "the file can still hide one");
});

test("a removed title's pick that holds a slot or title the file needs is cleared before the picks go in, and undo re-adds it", () => {
  const leaving = { ...game, id: C, external_id: "999" };
  const slotHolder = topPick(E, C, "2026-11", 2);
  const elsewhere = topPick(W0, C, "2026-09", 4);
  const current = lib([series, game, leaving], { topPicks: [slotHolder, elsewhere] });
  const parsed = parseBackup(v2([strip(series), strip(game)], [], { top_picks: [strip(topPick(OK, G1, "2026-11", 2))] }), NOW);
  const plan = planRestore(parsed, current, "me", seqId, NOW);
  assert.deepEqual(plan.remove, [C]);
  assert.deepEqual(plan.clearTopPicks, [E], "only the conflicting pick, and only of a removed title");

  // A stand-in top_picks table with both unique keys, written in importBacklog's order.
  const picks = new Map(current.topPicks.map((p) => [p.id, { ...p }]));
  const insertPicks = (rows, skipExisting = false) => {
    for (const r of rows) {
      if (skipExisting && picks.has(r.id)) continue;
      for (const p of picks.values()) {
        assert.ok(!(p.month === r.month && (p.position === r.position || p.item_id === r.item_id)), `pick ${r.id} collides`);
      }
      picks.set(r.id, { ...r });
    }
  };
  for (const id of plan.clearTopPicks) picks.delete(id);
  insertPicks(plan.topPicks);
  // Then a later step fails, before removed titles are deleted: undo.
  const undo = planUndo(plan, current, "me");
  for (const id of undo.deleteTopPicks) picks.delete(id);
  insertPicks(undo.reinsertClearedPicks, true);
  assert.deepEqual([...picks.keys()].sort(), [E, W0].sort(), "the account's picks are exactly as they were");
  assert.deepEqual(undo.reinsertChildren.topPicks.map((p) => p.id).sort(), [E, W0].sort(), "and after removal they come back with the title");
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

test("notes never lose text: the current note stays and a different file note is added after it", () => {
  const parsed = parseBackup(v2([
    { ...strip(series), notes: "  Watch with Sam.  " },
    { ...strip(game), notes: "Same." },
    { ...strip(series), id: A, external_id: "tv:2", notes: "Brand new." },
    { ...strip(series), id: B, external_id: "tv:3", notes: "Part" },
    { ...strip(series), id: C, external_id: "tv:4", notes: "From the file." },
  ]), NOW);
  const current = lib([series, game, { ...series, id: B, external_id: "tv:3" }, { ...series, id: C, external_id: "tv:4" }], {
    notes: new Map([[S1, "Newer text written since."], [G1, "Same."], [B, "Part of a longer note."]]),
  });
  const plan = planRestore(parsed, current, "me", seqId, NOW);
  const added = plan.insert[0].id;
  assert.ok(plan.insert.every((i) => i.notes === null), "items.notes is always sent as null");
  assert.deepEqual(plan.notes, [
    { item_id: S1, user_id: "me", notes: "Newer text written since.\n\nWatch with Sam.", previous: "Newer text written since." },
    { item_id: added, user_id: "me", notes: "Brand new.", previous: null },
    { item_id: C, user_id: "me", notes: "From the file.", previous: null },
  ], "same text and a file note already inside the current one write nothing");
  const undo = planUndo(plan, current, "me");
  assert.deepEqual(undo.putNotes, [{ item_id: S1, user_id: "me", notes: "Newer text written since." }], "undo puts back the exact note");
  assert.deepEqual(undo.clearNotes, [C]);
});

test("a title the file has no note for keeps its current note", () => {
  const parsed = parseBackup(v2([strip(series), { ...strip(game), notes: null }]), NOW);
  const current = lib([series, game], { notes: new Map([[S1, "Kept."], [G1, "Also kept."]]) });
  assert.deepEqual(planRestore(parsed, current, "me", seqId, NOW).notes, [], "no write, so nothing is lost");
});

test("blank notes are never written", () => {
  const parsed = parseBackup(v2([
    { ...strip(series), notes: "   \n\t " },
    { ...strip(game), notes: "" },
    { ...strip(series), id: A, external_id: "tv:2", notes: "  " },
  ]), NOW);
  const plan = planRestore(parsed, lib([series, game], { notes: new Map([[S1, "Current."]]) }), "me", seqId, NOW);
  assert.deepEqual(plan.notes, []);
});

test("an old array backup with notes restores them", () => {
  const parsed = parseBackup(JSON.stringify([{ ...strip(series), notes: "From v1." }, strip(game)]), NOW);
  const plan = planRestore(parsed, lib([]), "me", seqId, NOW);
  assert.equal(plan.notes.length, 1);
  assert.equal(plan.notes[0].notes, "From v1.");
  assert.equal(plan.notes[0].item_id, plan.insert.find((i) => i.title === "Show").id);
});

test("notes round-trip through export and restore", () => {
  const backup = buildBackup([series, game], [], new Map([[G1, "Round trip."]]), NOW);
  const plan = planRestore(parseBackup(JSON.stringify(backup), NOW), lib([series, game]), "me", seqId, NOW);
  assert.deepEqual(plan.notes, [{ item_id: G1, user_id: "me", notes: "Round trip.", previous: null }]);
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
