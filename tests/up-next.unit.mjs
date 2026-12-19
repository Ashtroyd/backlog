import assert from "node:assert/strict";
import { test } from "node:test";
import ts from "typescript";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/lib/up-next.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { classifyUpNext, splitUpNext, daysUntil, formatNextAir } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`);

const show = (progress, extra = {}) => ({ media_type: "series", progress, meta: {}, ...extra });
const avail = (aired, nextAirAt = null, ended) => ({ aired, latestAirAt: null, nextAirAt, ...(ended === undefined ? {} : { ended }) });

test("games and films always stay under Continue", () => {
  assert.equal(classifyUpNext({ media_type: "game", progress: null, meta: {} }, null), "continue");
  assert.equal(classifyUpNext({ media_type: "movie", progress: null, meta: {} }, avail(0)), "continue");
});

test("unknown availability keeps a show under Continue", () => {
  assert.equal(classifyUpNext(show(3), null), "continue");
  assert.equal(classifyUpNext(show(3), undefined), "continue");
});

test("unwatched aired episodes mean Continue", () => {
  assert.equal(classifyUpNext(show(3), avail(5, "2099-01-01T00:00:00Z")), "continue");
  assert.equal(classifyUpNext(show(null), avail(1)), "continue");
});

test("caught up with a scheduled episode means Waiting", () => {
  assert.equal(classifyUpNext(show(5), avail(5, "2099-01-01T00:00:00Z")), "waiting");
});

test("caught up on an ended show means Ended", () => {
  assert.equal(classifyUpNext(show(10), avail(10, null, true)), "ended");
});

test("caught up between seasons (no date, not ended) means Waiting", () => {
  assert.equal(classifyUpNext(show(8), avail(8, null, false)), "waiting");
  assert.equal(classifyUpNext(show(8), avail(8)), "waiting");
});

test("anime with every listed episode aired counts as ended", () => {
  const anime = { media_type: "anime", progress: 12, meta: { episodes: 12 } };
  assert.equal(classifyUpNext(anime, avail(12)), "ended");
  // A sequel episode already scheduled wins over the count.
  assert.equal(classifyUpNext(anime, avail(12, "2099-01-01T00:00:00Z")), "waiting");
  // Count unknown: wait rather than guess.
  assert.equal(classifyUpNext({ ...anime, meta: {} }, avail(12)), "waiting");
});

test("split keeps Continue order and sorts Waiting by next episode", () => {
  const items = [
    { id: "a", ...show(1) }, { id: "b", ...show(5) }, { id: "c", ...show(9) },
    { id: "d", ...show(2) }, { id: "e", ...show(4) }, { id: "f", ...show(7) },
  ];
  const out = splitUpNext(items, {
    a: avail(3),
    b: avail(5, "2099-03-01T00:00:00Z"),
    c: avail(9, null, true),
    d: avail(2),
    e: avail(4, "2099-01-01T00:00:00Z"),
    // f: no data yet
  });
  assert.deepEqual(out.continue.map((i) => i.id), ["a", "f"]);
  assert.deepEqual(out.waiting.map((i) => i.id), ["e", "b", "d"]);
  assert.deepEqual(out.ended.map((i) => i.id), ["c"]);
});

test("daysUntil counts local calendar days", () => {
  const now = new Date(2026, 11, 19, 23, 30).getTime();
  assert.equal(daysUntil(new Date(2026, 11, 20, 0, 15).toISOString(), now), 1);
  assert.equal(daysUntil(new Date(2026, 11, 19, 23, 58).toISOString(), now), 0);
  assert.equal(daysUntil(new Date(2026, 11, 26, 9, 7).toISOString(), now), 7);
  assert.equal(daysUntil("nonsense", now), null);
});

test("formatNextAir reads as today, tomorrow, weekday, then date", () => {
  const now = new Date(2026, 11, 19, 10).getTime();
  assert.match(formatNextAir(new Date(2026, 11, 19, 21, 7).toISOString(), now), /^Today, /);
  assert.equal(formatNextAir(new Date(2026, 11, 20, 21, 7).toISOString(), now), "Tomorrow");
  const weekday = new Date(2026, 11, 23, 21, 7);
  assert.equal(formatNextAir(weekday.toISOString(), now), weekday.toLocaleDateString(undefined, { weekday: "long" }));
  const later = new Date(2026, 11, 30, 21, 7);
  assert.equal(formatNextAir(later.toISOString(), now), later.toLocaleDateString(undefined, { month: "short", day: "numeric" }));
  const nextYear = new Date(2027, 0, 9, 21, 7);
  assert.match(formatNextAir(nextYear.toISOString(), now), /2027/);
  assert.equal(formatNextAir(null, now), null);
});

test("date-only stamps from anime sources stay on their calendar day, with no time", () => {
  const now = new Date(2026, 11, 19, 10).getTime();
  // Jikan: midnight UTC. Kitsu reader: end of that UTC day.
  assert.equal(daysUntil("2026-12-19T00:00:00+00:00", now), 0);
  assert.equal(daysUntil("2026-12-19T23:59:59.999Z", now), 0);
  assert.equal(daysUntil("2026-12-20T00:00:00Z", now), 1);
  assert.equal(formatNextAir("2026-12-19T00:00:00+00:00", now), "Today");
  assert.equal(formatNextAir("2026-12-20T23:59:59.999Z", now), "Tomorrow");
});
