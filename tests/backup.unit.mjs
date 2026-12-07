import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildBackup,
  parseBackup,
  watchSessionsToRestore,
  isIsoDate,
} from "../src/lib/backup.ts";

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
const series = { id: S1, user_id: "u", title: "Show", media_type: "series", status: "in_progress", progress: 3 };
const game = { id: G1, user_id: "u", title: "Game", media_type: "game", status: "backlog" };
const session = (id, item_id, created_at, extra = {}) => ({
  id, item_id, user_id: "u", watched_on: "2026-11-01",
  episodes: [{ ordinal: 1, season: 1, number: 1, title: "Pilot" }],
  is_rewatch: false, progress_before: 0, progress_after: 1,
  status_before: "backlog", started_at_before: null, created_at, ...extra,
});
const T = "2026-11-01T10:00:00Z";
const strip = ({ user_id: _u, ...rest }) => rest;

test("export includes items and dated watch history without user ids", () => {
  const backup = buildBackup([series, game], [session(W1, S1, "2026-11-01T10:00:00Z")], new Date("2026-12-07T00:00:00Z"));
  assert.equal(backup.format, "backlog-backup");
  assert.equal(backup.version, 2);
  assert.equal(backup.exported_at, "2026-12-07T00:00:00.000Z");
  assert.deepEqual(backup.items, [strip(series), strip(game)]);
  assert.equal(backup.watch_sessions.length, 1);
  assert.equal(backup.watch_sessions[0].watched_on, "2026-11-01");
  assert.ok(!("user_id" in backup.watch_sessions[0]));
});

test("a v2 backup round-trips through parse", () => {
  const backup = buildBackup([series], [session(W1, S1, "2026-11-01T10:00:00Z")]);
  const parsed = parseBackup(JSON.stringify(backup));
  assert.deepEqual(parsed.items, backup.items);
  assert.deepEqual(parsed.watchSessions, backup.watch_sessions);
});

test("old array backups still import, with no watch history of their own", () => {
  const parsed = parseBackup(JSON.stringify([strip(series), { nope: true }]));
  assert.deepEqual(parsed, { items: [strip(series)], watchSessions: null });
});

test("rejects unreadable, foreign and newer-version files", () => {
  assert.ok("error" in parseBackup("{"));
  assert.ok("error" in parseBackup(JSON.stringify({ items: [] })));
  assert.ok("error" in parseBackup(JSON.stringify({ format: "backlog-backup", version: 3, items: [] })));
});

test("drops malformed watch sessions", () => {
  const bad = [
    session(A, S1, T, { watched_on: "2026-99-99" }),
    session(B, S1, T, { episodes: [] }),
    session("not-a-uuid", S1, T),
    session(A, S1, T, { status_before: "paused" }),
    session(A, S1, "yesterday"),
    session(A, S1, T, { progress_after: 2 ** 31 }),
    session(C, S1, T, { progress_before: 2, progress_after: 1 }),
    session(D, S1, T, { episodes: [{ ordinal: 0, number: 1 }] }),
    session(E, S1, T, { is_rewatch: "no" }),
  ];
  const good = strip(session(OK, S1, "2026-11-01T10:00:00Z"));
  const parsed = parseBackup(JSON.stringify({ format: "backlog-backup", version: 2, items: [series], watch_sessions: [...bad, good] }));
  assert.deepEqual(parsed.watchSessions, [good]);
});

test("restore keeps current history for returning titles and merges the backup's", () => {
  const items = [strip(series), strip(game)];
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
  const current = [strip(session(W1, S1, "2026-11-02T00:00:00Z"))];
  assert.deepEqual(watchSessionsToRestore([strip(series)], null, current), current);
});

test("items Postgres would reject are dropped before the library is replaced", () => {
  const parsed = parseBackup(JSON.stringify([
    strip(series),
    { ...strip(series), id: "legacy-1" },
    { ...strip(series), id: uuid(99), status: "paused" },
  ]));
  assert.deepEqual(parsed.items, [strip(series)]);
});

test("watch dates must be real calendar days", () => {
  assert.ok(isIsoDate("2024-02-29"));
  for (const d of ["2026-02-30", "2026-13-01", "2026-1-1", "", null]) assert.ok(!isIsoDate(d));
});
