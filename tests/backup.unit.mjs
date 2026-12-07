import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildBackup,
  parseBackup,
  watchSessionsToRestore,
} from "../src/lib/backup.ts";

const series = { id: "s1", user_id: "u", title: "Show", media_type: "series", status: "in_progress", progress: 3 };
const game = { id: "g1", user_id: "u", title: "Game", media_type: "game", status: "backlog" };
const session = (id, item_id, created_at, extra = {}) => ({
  id, item_id, user_id: "u", watched_on: "2026-11-01",
  episodes: [{ ordinal: 1, season: 1, number: 1, title: "Pilot" }],
  is_rewatch: false, progress_before: 0, progress_after: 1,
  status_before: "backlog", started_at_before: null, created_at, ...extra,
});
const strip = ({ user_id: _u, ...rest }) => rest;

test("export includes items and dated watch history without user ids", () => {
  const backup = buildBackup([series, game], [session("w1", "s1", "2026-11-01T10:00:00Z")], new Date("2026-12-07T00:00:00Z"));
  assert.equal(backup.format, "backlog-backup");
  assert.equal(backup.version, 2);
  assert.equal(backup.exported_at, "2026-12-07T00:00:00.000Z");
  assert.deepEqual(backup.items, [strip(series), strip(game)]);
  assert.equal(backup.watch_sessions.length, 1);
  assert.equal(backup.watch_sessions[0].watched_on, "2026-11-01");
  assert.ok(!("user_id" in backup.watch_sessions[0]));
});

test("a v2 backup round-trips through parse", () => {
  const backup = buildBackup([series], [session("w1", "s1", "2026-11-01T10:00:00Z")]);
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
    session("a", "s1", "t", { watched_on: "Nov 1" }),
    session("b", "s1", "t", { episodes: [] }),
    session("c", "s1", "t", { progress_before: 2, progress_after: 1 }),
    session("d", "s1", "t", { episodes: [{ ordinal: 0, number: 1 }] }),
    session("e", "s1", "t", { is_rewatch: "no" }),
  ];
  const good = strip(session("ok", "s1", "2026-11-01T10:00:00Z"));
  const parsed = parseBackup(JSON.stringify({ format: "backlog-backup", version: 2, items: [series], watch_sessions: [...bad, good] }));
  assert.deepEqual(parsed.watchSessions, [good]);
});

test("restore keeps current history for returning titles and merges the backup's", () => {
  const items = [strip(series), strip(game)];
  const current = [
    strip(session("w1", "s1", "2026-11-02T00:00:00Z", { watched_on: "2026-11-02" })),
    strip(session("w9", "gone", "2026-11-03T00:00:00Z")),
  ];
  const fromBackup = [
    strip(session("w0", "s1", "2026-11-01T00:00:00Z")),
    strip(session("w1", "s1", "2026-11-02T00:00:00Z", { watched_on: "2026-10-30" })),
    strip(session("wg", "g1", "2026-11-01T00:00:00Z")),
  ];
  const restored = watchSessionsToRestore(items, fromBackup, current);
  assert.deepEqual(restored.map((s) => s.id), ["w0", "w1"]);
  assert.equal(restored[1].watched_on, "2026-10-30", "backup wins on the same id");
});

test("restoring an old backup keeps the current history instead of deleting it", () => {
  const current = [strip(session("w1", "s1", "2026-11-02T00:00:00Z"))];
  assert.deepEqual(watchSessionsToRestore([strip(series)], null, current), current);
});
