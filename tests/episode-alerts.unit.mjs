import assert from "node:assert/strict";
import { test } from "node:test";
import ts from "typescript";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/lib/episode-alerts.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { decideAlert, buildPayload, supportedEpisodeId } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`);

const now = Date.parse("2026-12-07T17:00:00Z");
const item = (overrides = {}) => ({ id: "a", user_id: "u", title: "Show A", media_type: "series", progress: 4, ...overrides });
const state = (aired, hoursAgo = 24) => ({ aired, checked_at: new Date(now - hoursAgo * 3_600_000).toISOString() });

test("first check is a baseline, not an alert", () => {
  assert.equal(decideAlert(item(), 10, undefined, now).notify, false);
});
test("alerts when more episodes aired than last time and than watched", () => {
  assert.equal(decideAlert(item(), 6, state(5), now).notify, true);
});
test("no alert when the user already watched past the new count", () => {
  assert.equal(decideAlert(item({ progress: 6 }), 6, state(5), now).notify, false);
});
test("no alert when nothing new aired", () => {
  assert.equal(decideAlert(item(), 5, state(5), now).notify, false);
});
test("a week-old baseline is reset instead of announcing a backlog", () => {
  assert.equal(decideAlert(item(), 20, state(5, 24 * 8), now).notify, false);
});
test("single alert names the title and unwatched count", () => {
  assert.deepEqual(buildPayload([{ item: item({ media_type: "anime" }), aired: 6 }]),
    { title: "New episode available", body: "Show A: 2 episodes to watch", url: "/anime?item=a", tag: "episode-a" });
});
test("several alerts become one digest", () => {
  const list = ["A", "B", "C", "D"].map((t, i) => ({ item: item({ id: String(i), title: t }), aired: 9 }));
  assert.deepEqual(buildPayload(list), { title: "New episodes for 4 shows", body: "A, B, C and 1 more", url: "/", tag: "episode-digest" });
  assert.equal(buildPayload([]), null);
});
test("only source IDs the episode checker understands", () => {
  assert.equal(supportedEpisodeId("anime", "kitsu:12"), true);
  assert.equal(supportedEpisodeId("series", "kitsu:12"), false);
  assert.equal(supportedEpisodeId("movie", "12"), false);
});
