import assert from "node:assert/strict";
import { test } from "node:test";
import ts from "typescript";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/lib/quick-edit.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { undoPatchFor, nextEpisode, waitingDetail, surprisePick, ratingForKey, RATING_STEPS } = await import(
  `data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`
);

const item = (overrides = {}) => ({
  id: "a", media_type: "series", title: "Show", status: "in_progress", progress: 3, rating: null,
  started_at: "2026-11-01", completed_at: null, is_favorite: false, pinned_at: null, hours_played: null,
  release_year: 2024, meta: { episodes: 10 }, ...overrides,
});

test("undo for a status change restores status and the original finish date", () => {
  const done = item({ status: "completed", completed_at: "2025-03-04T10:00:00Z" });
  assert.deepEqual(undoPatchFor(done, { status: "in_progress" }), { status: "completed", completed_at: "2025-03-04T10:00:00Z" });
});
test("undo only touches the fields the patch changed", () => {
  assert.deepEqual(undoPatchFor(item(), { status: "completed", started_at: "2026-12-18" }), {
    status: "in_progress", completed_at: null, started_at: "2026-11-01",
  });
  assert.deepEqual(undoPatchFor(item({ rating: 3.5 }), { rating: null }), { rating: 3.5 });
});

test("+1 episode is offered only for episodic titles in progress and not caught up", () => {
  assert.equal(nextEpisode(item()), 4);
  assert.equal(nextEpisode(item({ progress: null })), 1);
  assert.equal(nextEpisode(item({ progress: 10 })), null);
  assert.equal(nextEpisode(item({ status: "backlog" })), null);
  assert.equal(nextEpisode(item({ media_type: "movie" })), null);
  assert.equal(nextEpisode(item({ meta: {} , progress: 40 })), 41);
});

test("waiting detail shows what helps pick: platform for games, episodes for shows", () => {
  assert.equal(waitingDetail(item({ media_type: "game", meta: { platforms: ["PC", "PS5", "Switch"] } })), "2024 · PC +2");
  assert.equal(waitingDetail(item({ media_type: "game", meta: { platforms: ["PS5"] } })), "2024 · PS5");
  assert.equal(waitingDetail(item({ media_type: "anime", meta: { episodes: 1 } })), "2024 · 1 ep");
  assert.equal(waitingDetail(item({ media_type: "movie" })), "2024");
  assert.equal(waitingDetail(item({ media_type: "movie", release_year: null })), null);
});

test("surprise pick prefers titles still waiting", () => {
  const pool = [{ id: 1, status: "completed" }, { id: 2, status: "backlog" }, { id: 3, status: "backlog" }];
  assert.equal(surprisePick(pool, () => 0).id, 2);
  assert.equal(surprisePick(pool, () => 0.999).id, 3);
  assert.equal(surprisePick([{ id: 9, status: "completed" }], () => 0.5).id, 9);
  assert.equal(surprisePick([], () => 0.5), null);
});

test("rating keys step by half a star within 0.5–5", () => {
  assert.deepEqual(RATING_STEPS, [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5]);
  assert.equal(ratingForKey(null, "ArrowRight"), 0.5);
  assert.equal(ratingForKey(3, "ArrowLeft"), 2.5);
  assert.equal(ratingForKey(5, "ArrowUp"), 5);
  assert.equal(ratingForKey(0.5, "ArrowDown"), 0.5);
  assert.equal(ratingForKey(2, "End"), 5);
  assert.equal(ratingForKey(2, "Tab"), undefined);
});
