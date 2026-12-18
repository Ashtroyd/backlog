import assert from "node:assert/strict";
import { test } from "node:test";
import ts from "typescript";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/lib/episode-ratings.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { groupWatchedEpisodes, ratingSummary, toRatingMap, BLOCK } = await import(
  `data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`
);

const ep = (ordinal, season, number, title = null) => ({ ordinal, season, number, title });
const catalogue = [ep(1, 1, 1, "Pilot"), ep(2, 1, 2), ep(3, 1, 3), ep(4, 2, 1, "Return"), ep(5, 2, 2), ep(6, 2, 3)];
const r = (kind, key, rating, note = null) => ({ item_id: "i", kind, key, rating, note });

test("watched episodes group by season, newest season first, with averages", () => {
  const ratings = toRatingMap([r("episode", 1, 4), r("episode", 2, 3), r("episode", 4, 5), r("season", 1, 2)]);
  const groups = groupWatchedEpisodes(5, catalogue, ratings);
  assert.deepEqual(groups.map((g) => [g.id, g.label, g.season, g.episodes.map((e) => e.ordinal), g.average, g.rated]), [
    ["s2", "Season 2", 2, [4, 5], 5, 1],
    ["s1", "Season 1", 1, [1, 2, 3], 3.5, 2],
  ]);
});

test("without seasons: one plain group, or blocks of 25 for long shows", () => {
  const short = groupWatchedEpisodes(3, null, new Map());
  assert.deepEqual(short.map((g) => [g.label, g.season, g.episodes.map((e) => e.number)]), [["Episodes", null, [1, 2, 3]]]);
  assert.equal(BLOCK, 25);
  const long = groupWatchedEpisodes(60, null, toRatingMap([r("episode", 55, 4)]));
  assert.deepEqual(long.map((g) => [g.id, g.label, g.episodes.length, g.average]), [
    ["51-60", "Episodes 51–60", 10, 4],
    ["26-50", "Episodes 26–50", 25, null],
    ["1-25", "Episodes 1–25", 25, null],
  ]);
  assert.deepEqual(groupWatchedEpisodes(0, catalogue, new Map()), []);
});

test("progress past the catalogue falls back to numbered blocks", () => {
  // Episode 7 isn't in the catalogue, so seasons can't be trusted for it.
  const groups = groupWatchedEpisodes(7, catalogue, new Map());
  assert.deepEqual(groups.map((g) => g.label), ["Episodes"]);
  assert.equal(groups[0].episodes[0].season, 1);
  assert.equal(groups[0].episodes[6].season, null);
});

test("summary: count, average and favourite (earliest on a tie); seasons and notes don't count", () => {
  assert.deepEqual(ratingSummary(new Map(), catalogue), { rated: 0, average: null, best: null, bestRating: null });
  const s = ratingSummary(toRatingMap([r("episode", 2, 4.5), r("episode", 5, 4.5), r("episode", 3, 2), r("season", 1, 5), r("episode", 6, null, "note only")]), catalogue);
  assert.equal(s.rated, 3);
  assert.equal(s.average, 3.7);
  assert.equal(s.best.ordinal, 2);
  assert.equal(s.bestRating, 4.5);
  assert.equal(ratingSummary(toRatingMap([r("episode", 9, 3)]), null).best.number, 9);
});
