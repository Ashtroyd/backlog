import assert from "node:assert/strict";
import { test } from "node:test";
import ts from "typescript";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/lib/diary.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { buildDiaryMonth, monthRange, shiftMonth, formatMinutes } = await import(
  `data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`
);

const item = (id, media_type, overrides = {}) => ({ id, title: id, cover_url: null, media_type, status: "in_progress", completed_at: null, ...overrides });
const entry = (id, item_id, logged_on, overrides = {}) => ({
  id, item_id, logged_on, minutes: null, rating: null, note: null, is_rewatch: false, finished: false,
  created_at: `${logged_on}T20:00:00Z`, ...overrides,
});

test("month helpers", () => {
  assert.deepEqual(monthRange("2024-02"), { first: "2024-02-01", last: "2024-02-29", days: 29 });
  assert.equal(shiftMonth("2026-01", -1), "2025-12");
  assert.equal(shiftMonth("2026-12", 1), "2027-01");
  assert.equal(formatMinutes(45), "45 min");
  assert.equal(formatMinutes(90), "1 h 30 min");
  assert.equal(formatMinutes(120), "2 h");
});

test("entries, episode sessions and completions land on their days, newest first", () => {
  const items = [
    item("game", "game"),
    item("film", "movie", { status: "completed", completed_at: "2026-12-03T12:00:00Z" }),
    item("show", "series"),
    item("old", "movie", { status: "completed", completed_at: "2026-11-30T23:00:00Z" }),
  ];
  const days = buildDiaryMonth(
    "2026-12",
    [entry("e1", "game", "2026-12-05", { minutes: 90, note: "Boss" }), entry("e2", "film", "2026-12-03", { finished: true, rating: 4 })],
    [{ id: "w1", item_id: "show", watched_on: "2026-12-05", episodes: [{}, {}], is_rewatch: false, created_at: "2026-12-05T21:00:00Z" }],
    items,
  );
  assert.deepEqual(days.map((d) => d.date), ["2026-12-05", "2026-12-03"]);
  const fifth = days[0].events;
  assert.deepEqual(fifth.map((e) => [e.kind, e.item.id, e.detail]), [["episodes", "show", "2 episodes"], ["played", "game", "1 h 30 min"]]);
  assert.equal(fifth[1].entryId, "e1");
  assert.equal(fifth[0].entryId, null);
  // The film's "finished" entry stands in for its completion: no duplicate.
  assert.deepEqual(days[1].events.map((e) => [e.kind, e.rating]), [["finished", 4]]);
});

test("completions without an entry still appear; rewatches and replays are named", () => {
  const items = [
    item("done", "game", { status: "completed", completed_at: "2026-12-10T08:00:00Z" }),
    item("film", "movie", { status: "completed", completed_at: "2025-01-01T12:00:00Z" }),
    item("replay", "game", { status: "completed", completed_at: "2025-01-01T12:00:00Z" }),
  ];
  const days = buildDiaryMonth(
    "2026-12",
    [entry("r1", "film", "2026-12-12", { is_rewatch: true, finished: true }), entry("r2", "replay", "2026-12-12", { is_rewatch: true, minutes: 60 })],
    [],
    items,
  );
  assert.deepEqual(days.map((d) => [d.date, d.events.map((e) => e.kind).sort()]), [
    ["2026-12-12", ["replayed", "rewatched"]],
    ["2026-12-10", ["finished"]],
  ]);
});

test("titles no longer in the library and other months are left out", () => {
  const days = buildDiaryMonth(
    "2026-12",
    [entry("gone", "deleted", "2026-12-01"), entry("nov", "x", "2026-11-30")],
    [{ id: "w", item_id: "x", watched_on: "2027-01-01", episodes: [{}], is_rewatch: true, created_at: "2027-01-01T00:00:00Z" }],
    [item("x", "anime")],
  );
  assert.deepEqual(days, []);
});
