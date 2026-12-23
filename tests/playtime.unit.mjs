import assert from "node:assert/strict";
import { test } from "node:test";
import ts from "typescript";
import { readFile } from "node:fs/promises";

const toUrl = async (path, replace = {}) => {
  let out = ts.transpileModule(await readFile(new URL(path, import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  for (const [from, to] of Object.entries(replace)) out = out.replace(from, to);
  return `data:text/javascript;base64,${Buffer.from(out).toString("base64")}`;
};
const titles = await toUrl("../src/lib/game-title.ts");
const sync = await toUrl("../src/lib/steam-sync.ts", { '"./game-title"': JSON.stringify(titles) });
const cleanup = await toUrl("../src/lib/import-cleanup.ts");
const { buildPlaytime } = await import(await toUrl("../src/lib/playtime.ts", { '"./steam-sync"': JSON.stringify(sync), '"./import-cleanup"': JSON.stringify(cleanup) }));

const item = (id, external_id, extra = {}) => ({ id, external_id, title: `Title ${id}`, cover_url: null, media_type: "game", hours_played: 100, is_private: false, ...extra });
const log = (item_id, logged_on, minutes) => ({ item_id, logged_on, minutes });
const steam = (appid, last_played, minutes = 600, extra = {}) => ({ appid, name: `Game ${appid}`, minutes, last_played, dismissed: false, ...extra });

test("sessions add up per game inside the month only, most played first", () => {
  const p = buildPlaytime("2026-12", [log("a", "2026-12-01", 30), log("b", "2026-12-31", 90), log("a", "2026-12-05", 45),
    log("a", "2026-11-30", 500), log("a", "2027-01-01", 500), log("a", "2026-12-06", null), log("film", "2026-12-06", 120), log("gone", "2026-12-06", 60)],
  [item("a", "1"), item("b", "2"), item("film", "3", { media_type: "movie" })], []);
  assert.equal(p.minutes, 165);
  assert.deepEqual(p.games.map((g) => [g.id, g.minutes]), [["b", 90], ["a", 75]]);
  assert.equal(buildPlaytime("2026", [log("a", "2026-11-30", 500), log("a", "2027-01-01", 500)], [item("a", "1")], []).minutes, 500);
});

test("Steam-only games are listed with all-time hours and never counted", () => {
  const p = buildPlaytime("2026-12", [log("a", "2026-12-20", 60)],
    [item("a", "1"), item("b", "2"), item("c", "tt3", { title: "Hollow Knight" })], [
      steam("1", "2026-12-20T10:00:00+00:00"),
      steam("2", "2026-12-02T10:00:00+00:00", 6000),
      steam("3", "2026-12-03T10:00:00+00:00", 90, { name: "Hollow Knight\u2122" }),
      steam("4", "2026-12-03T10:00:00+00:00", 1200),
      steam("5", "2026-11-03T10:00:00+00:00"),
      steam("6", null), steam("7", "2026-12-03T10:00:00+00:00", 0),
      steam("8", "2026-12-03T10:00:00+00:00", 60, { dismissed: true }),
      steam("9", "2026-12-03T10:00:00+00:00", 60, { name: "Wallpaper Engine" }),
    ]);
  assert.equal(p.minutes, 60);
  assert.deepEqual(p.steamOnly.map((g) => [g.title, g.hours]), [["Title b", 100], ["Game 4", 20], ["Hollow Knight", 1.5]]);
});

test("the share card leaves private games out entirely", () => {
  const args = ["2026-12", [log("a", "2026-12-20", 60), log("s", "2026-12-20", 600)], [item("a", "1"), item("s", "2", { is_private: true }), item("t", "3", { is_private: true })],
    [steam("2", "2026-12-20T00:00:00Z"), steam("3", "2026-12-20T00:00:00Z")]];
  const page = buildPlaytime(...args), card = buildPlaytime(...args, true);
  assert.equal(page.minutes, 660);
  assert.equal(page.games[0].isPrivate, true);
  assert.equal(card.minutes, 60);
  assert.deepEqual([card.games.map((g) => g.id), card.steamOnly], [["a"], []]);
});
