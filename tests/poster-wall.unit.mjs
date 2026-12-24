import assert from "node:assert/strict";
import { test } from "node:test";
import ts from "typescript";
import { readFile } from "node:fs/promises";

async function load(path) {
  const source = await readFile(new URL(path, import.meta.url), "utf8");
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`);
}
const { wallItems, wallCounts } = await load("../src/lib/poster-wall.ts");

const item = (id, media_type, status, rating, completed_at, updated_at = "2026-01-01T00:00:00Z") =>
  ({ id, title: id, media_type, status, rating, completed_at, updated_at });
const items = [
  item("a", "game", "completed", 4, "2026-03-01"),
  item("b", "movie", "completed", 5, "2025-12-01"),
  item("c", "movie", "completed", null, "2026-05-01"),
  item("d", "anime", "in_progress", 5, null),
  item("e", "game", "completed", 4, null, "2026-04-01T00:00:00Z"),
  item("f", "series", "completed", 4, "2026-03-01"),
];

test("the wall shows finished titles only, newest finish first", () => {
  assert.deepEqual(wallItems(items, "all", "recent").map((i) => i.id), ["c", "e", "a", "f", "b"]);
});

test("top rated puts unrated last and breaks ties by newest finish", () => {
  assert.deepEqual(wallItems(items, "all", "rating").map((i) => i.id), ["b", "e", "a", "f", "c"]);
});

test("a scope narrows to one media type and counts ignore unfinished titles", () => {
  assert.deepEqual(wallItems(items, "movie", "recent").map((i) => i.id), ["c", "b"]);
  assert.deepEqual(wallCounts(items), { game: 2, movie: 2, series: 1, anime: 0 });
});

test("sorting does not reorder the caller's array", () => {
  const before = items.map((i) => i.id);
  wallItems(items, "all", "rating");
  assert.deepEqual(items.map((i) => i.id), before);
});
