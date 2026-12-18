import assert from "node:assert/strict";
import { test } from "node:test";
import ts from "typescript";
import { readFile } from "node:fs/promises";

async function load(path) {
  const source = await readFile(new URL(path, import.meta.url), "utf8");
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`);
}
const { parseGenericCsv, parseCsvRows, mapStatus, rescaleRatings, parseDate, detectColumns } = await load("../src/lib/csv-import.ts");
const { mapAniListEntry } = await load("../src/lib/anilist.ts");

test("CSV rows handle quotes, embedded commas and a byte-order mark", () => {
  assert.deepEqual(parseCsvRows('\ufeffName,Note\r\n"Hello, World","He said ""hi"""\n\n'), [
    ["Name", "Note"],
    ["Hello, World", 'He said "hi"'],
  ]);
});

test("TV Time episode history folds into one row per show with the latest date", () => {
  const csv = [
    "tv_show_name,episode_season_number,episode_number,created_at",
    "Severance,1,1,2022-02-20 21:00:00",
    "Severance,1,2,2022-03-01 21:00:00",
    "Dark,1,1,2020-07-01 10:00:00",
  ].join("\n");
  const out = parseGenericCsv(csv);
  assert.equal(out.source, "TV Time");
  assert.equal(out.hasStatus, false);
  assert.deepEqual(out.titles.map((t) => [t.title, t.date, t.rows]), [
    ["Severance", "2022-03-01", 2],
    ["Dark", "2020-07-01", 1],
  ]);
});

test("Trakt exports keep films and shows with the same name apart and rescale 10-point ratings", () => {
  const csv = [
    "type,title,year,trakt_rating,rating,watched_at",
    "movie,Dune,2021,8,9,2021-10-22T20:00:00.000Z",
    "show,Dune,2021,,,2022-01-02T20:00:00.000Z",
    "episode,The Bear,2022,,7,2023-07-01T20:00:00.000Z",
  ].join("\n");
  const out = parseGenericCsv(csv);
  assert.equal(out.source, "Trakt");
  assert.deepEqual(out.titles.map((t) => [t.title, t.kind, t.rating, t.date]), [
    ["Dune", "movie", 4.5, "2021-10-22"],
    ["Dune", "series", null, "2022-01-02"],
    ["The Bear", "series", 3.5, "2023-07-01"],
  ]);
});

test("Backloggd-style game exports map statuses and keep 5-star ratings", () => {
  const csv = [
    "Game Name,Platform,Status,Rating,Review",
    "Hades,PC,Completed,4.5,Loved it",
    "Celeste,Switch,Playing,,",
    "Elden Ring,PC,Backlog,,",
    "Anthem,PC,Abandoned,1,",
    "Hollow Knight,PC,Shelved,,",
  ].join("\n");
  const out = parseGenericCsv(csv);
  assert.equal(out.source, "Backloggd");
  assert.equal(out.hasStatus, true);
  assert.deepEqual(out.titles.map((t) => [t.title, t.status, t.rating, t.review]), [
    ["Hades", "completed", 4.5, "Loved it"],
    ["Celeste", "in_progress", null, null],
    ["Elden Ring", "backlog", null, null],
    ["Anthem", "dropped", 1, null],
    ["Hollow Knight", "dropped", null, null],
  ]);
});

test("status words cover common export vocabularies", () => {
  const cases = {
    "Plan to Watch": "backlog", Wishlist: "backlog", "Want to play": "backlog", "Not started": "backlog",
    Watching: "in_progress", "Currently playing": "in_progress", "In Progress": "in_progress",
    "On-Hold": "on_hold", Paused: "on_hold", Dropped: "dropped", Retired: "dropped",
    Played: "completed", Finished: "completed", Beaten: "completed", Watched: "completed",
  };
  for (const [word, status] of Object.entries(cases)) assert.equal(mapStatus(word), status, word);
  assert.equal(mapStatus(""), null);
  assert.equal(mapStatus("Favourite"), null);
});

test("rating scale is inferred from the file's largest value", () => {
  assert.deepEqual(rescaleRatings([3, 4.5, null]), [3, 4.5, null]);
  assert.deepEqual(rescaleRatings([7, 10, 0]), [3.5, 5, null]);
  assert.deepEqual(rescaleRatings([85, 40, 1]), [4.5, 2, 0.5]);
});

test("dates accept ISO stamps and readable dates, and reject junk", () => {
  assert.equal(parseDate("2024-05-06T10:00:00Z"), "2024-05-06");
  assert.equal(parseDate("May 6, 2024 UTC"), "2024-05-06");
  assert.equal(parseDate("someday"), null);
});

test("a file without a title column is refused; specific aliases beat generic ones", () => {
  assert.equal(parseGenericCsv("foo,bar\n1,2"), null);
  assert.equal(parseGenericCsv("title\n"), null);
  const cols = detectColumns(["Name", "Series", "Show Name", "Date", "Watched At"]);
  assert.equal(cols.title, 2);
  assert.equal(cols.date, 4);
});

test("AniList entries map to MyAnimeList ids, statuses and 5-star ratings", () => {
  const entry = (over = {}) => ({
    status: "CURRENT", progress: 5, score: 8.5,
    startedAt: { year: 2024, month: 1, day: 2 }, completedAt: { year: null, month: null, day: null },
    media: { id: 21, idMal: 21, title: { english: "One Piece", romaji: "ONE PIECE" }, coverImage: { large: "https://img/op.jpg" }, episodes: null, seasonYear: 1999 },
    ...over,
  });
  assert.deepEqual(mapAniListEntry(entry()), {
    externalId: "21", anilistId: "21", title: "One Piece", coverUrl: "https://img/op.jpg", year: 1999, episodes: null,
    progress: 5, status: "in_progress", rating: 4.5, startedAt: "2024-01-02", completedAt: null,
  });
  const done = mapAniListEntry(entry({ status: "COMPLETED", score: 0, completedAt: { year: 2024, month: 12, day: 31 },
    media: { id: 5, idMal: null, title: { english: null, romaji: "Bocchi" }, coverImage: {}, episodes: 12, seasonYear: null } }));
  assert.equal(done.externalId, null);
  assert.equal(done.title, "Bocchi");
  assert.equal(done.status, "completed");
  assert.equal(done.rating, null);
  assert.equal(done.completedAt, "2024-12-31");
  assert.equal(mapAniListEntry(entry({ status: "PLANNING" })).status, "backlog");
  assert.equal(mapAniListEntry(entry({ status: "PAUSED" })).status, "on_hold");
  assert.equal(mapAniListEntry(entry({ status: "REPEATING" })).status, "in_progress");
  assert.equal(mapAniListEntry(entry({ status: "DROPPED" })).status, "dropped");
});
