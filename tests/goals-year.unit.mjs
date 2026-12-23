import assert from "node:assert/strict";
import { test } from "node:test";
import ts from "typescript";
import { readFile } from "node:fs/promises";

async function load(path) {
  const source = await readFile(new URL(path, import.meta.url), "utf8");
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`);
}
const { goalProgress, yearFraction, countTowardGoal, sortGoals, goalNoun } = await load("../src/lib/goals.ts");
const { buildYearStory, storyYears, UNLOCK_AT } = await load("../src/lib/year-story.ts");

const done = (media_type, completed_at, extra = {}) => ({
  id: `${media_type}-${completed_at}`, title: completed_at, cover_url: null, media_type, status: "completed",
  completed_at, rating: null, genres: [], hours_played: null, is_favorite: false, ...extra,
});

test("year fraction runs 0→1 in UTC and clamps outside the year", () => {
  assert.equal(yearFraction(2026, new Date("2026-01-01T00:00:00Z")), 0);
  assert.equal(yearFraction(2025, new Date("2026-03-01T00:00:00Z")), 1);
  assert.equal(yearFraction(2027, new Date("2026-03-01T00:00:00Z")), 0);
  assert.ok(Math.abs(yearFraction(2026, new Date("2026-07-02T12:00:00Z")) - 0.5) < 0.001);
});

test("goal progress counts in-scope finishes and compares with a steady pace", () => {
  const items = [done("game", "2026-02-01T10:00:00Z"), done("game", "2026-05-01T10:00:00Z"), done("movie", "2026-05-02T10:00:00Z"),
    done("game", "2025-12-31T23:00:00Z"), { ...done("game", "2026-03-01T10:00:00Z"), status: "in_progress" }];
  const mid = new Date("2026-07-02T12:00:00Z");
  assert.equal(countTowardGoal(items, { year: 2026, scope: "game" }), 2);
  assert.equal(countTowardGoal(items, { year: 2026, scope: "all" }), 3);
  assert.deepEqual(
    (({ done, delta, status }) => ({ done, delta, status }))(goalProgress({ year: 2026, scope: "game", target: 12 }, items, mid)),
    { done: 2, delta: -4, status: "4 behind pace" },
  );
  assert.equal(goalProgress({ year: 2026, scope: "all", target: 6 }, items, mid).status, "On pace");
  assert.equal(goalProgress({ year: 2026, scope: "all", target: 2 }, items, mid).status, "Done");
  assert.equal(goalProgress({ year: 2026, scope: "all", target: 3 }, items, new Date("2026-02-01T00:00:00Z")).status, "Done");
  assert.equal(goalProgress({ year: 2026, scope: "all", target: 4 }, items, new Date("2026-02-15T00:00:00Z")).status, "3 ahead of pace");
  assert.equal(goalProgress({ year: 2025, scope: "game", target: 5 }, items, mid).status, "Finished 1 of 5");
});

test("goals sort overall first and nouns agree", () => {
  assert.deepEqual(sortGoals([{ scope: "anime" }, { scope: "all" }, { scope: "game" }]).map((g) => g.scope), ["all", "game", "anime"]);
  assert.equal(goalNoun("movie", 1), "film");
  assert.equal(goalNoun("movie", 3), "films");
  assert.equal(goalNoun("series", 2), "series");
});

test("year story: finishes by type and month, hours, episodes, busiest day", () => {
  const items = [
    done("game", "2026-01-10T12:00:00Z", { rating: 4, genres: ["RPG", "Action"], hours_played: 30.5 }),
    done("movie", "2026-01-20T12:00:00Z", { rating: 5, genres: ["Drama"] }),
    done("anime", "2026-03-03T12:00:00Z", { rating: 5, genres: ["Action"], is_favorite: true }),
    done("game", "2025-06-01T12:00:00Z", { rating: 5 }),
    { ...done("series", "2026-04-01T12:00:00Z"), status: "in_progress", completed_at: null },
  ];
  const s = buildYearStory(2026, items,
    [{ item_id: "other", logged_on: "2026-03-03", minutes: 90 }, { item_id: "other", logged_on: "2026-03-03", minutes: null }, { item_id: "other", logged_on: "2025-12-31", minutes: 600 }],
    [{ watched_on: "2026-03-03", episodes: [{}, {}, {}] }, { watched_on: "2026-02-01", episodes: [{}] }]);
  assert.equal(s.finished.length, 3);
  assert.deepEqual(s.byType, { game: 1, movie: 1, series: 0, anime: 1 });
  assert.deepEqual(s.byMonth.slice(0, 4), [2, 0, 1, 0]);
  assert.equal(s.busiestMonth, 0);
  // A few synced sessions add to the hours on finished games, never replace them.
  assert.equal(s.hoursPlayed, 32);
  assert.equal(s.hoursFrom, "both");
  assert.equal(s.episodesWatched, 4);
  assert.deepEqual(s.busiestDay, { date: "2026-03-03", count: 4 });
  assert.equal(s.activeDays, 4);
  assert.equal(s.activity, 3 + 2 + 2);
  assert.equal(s.averageRating, 4.7);
  // 5★ ties: the favourite first, then the later finish.
  assert.deepEqual(s.topRated.map((i) => i.media_type), ["anime", "movie", "game"]);
  assert.deepEqual(s.topGenres, [{ genre: "Action", count: 2 }, { genre: "Drama", count: 1 }, { genre: "RPG", count: 1 }]);
  assert.equal(s.first.media_type, "game");
  assert.equal(s.last.media_type, "anime");
});

test("an empty year has no busiest month or day, and the picker always offers this year", () => {
  const s = buildYearStory(2030, [], [], []);
  assert.equal(s.busiestMonth, null);
  assert.equal(s.busiestDay, null);
  assert.equal(s.hoursPlayed, null);
  assert.equal(s.hoursFrom, null);
  assert.equal(s.activity < UNLOCK_AT, true);
  assert.deepEqual(storyYears([done("game", "2024-05-01T00:00:00Z"), done("game", "2024-06-01T00:00:00Z")], new Date("2026-01-01T00:00:00Z")), [2026, 2024]);
});

test("year hours take the larger of logged and finished hours per game, never both", () => {
  const game = (id, hours_played) => ({ ...done("game", "2026-05-01T12:00:00Z"), id, hours_played });
  const log = (item_id, minutes) => ({ item_id, logged_on: "2026-05-01", minutes });
  const hours = (items, entries) => (({ hoursPlayed, hoursFrom }) => [hoursPlayed, hoursFrom])(buildYearStory(2026, items, entries, []));
  assert.deepEqual(hours([game("a", 8)], [log("a", 270)]), [8, "finished"], "sessions already inside the total");
  assert.deepEqual(hours([game("a", 2)], [log("a", 180)]), [3, "logged"]);
  assert.deepEqual(hours([game("a", 8)], [log("b", 60)]), [9, "both"]);
});
