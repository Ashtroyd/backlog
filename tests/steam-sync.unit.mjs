import assert from "node:assert/strict";
import { test } from "node:test";
import ts from "typescript";
import { readFile } from "node:fs/promises";

const toUrl = async (path, replace = {}) => {
  let out = ts.transpileModule(await readFile(new URL(path, import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  for (const [from, to] of Object.entries(replace)) out = out.replace(from, to);
  return `data:text/javascript;base64,${Buffer.from(out).toString("base64")}`;
};
const titleUrl = await toUrl("../src/lib/game-title.ts");
const { baseTitle } = await import(titleUrl);
const { lastPlayedByItem, sortByRecentPlay, planSteamSync, planSteamImport, steamSuggestions, syncSummary, MAX_ENTRY_MINUTES } =
  await import(await toUrl("../src/lib/steam-sync.ts", { '"./game-title"': JSON.stringify(titleUrl) }));

const unix = (iso) => Date.parse(iso) / 1000;
const game = (appid, minutes, lastPlayed = "2026-12-17T20:00:00Z", name = `Game ${appid}`, recentMinutes = 0) => ({ appid, name, minutes, lastPlayed: lastPlayed ? unix(lastPlayed) : 0, recentMinutes });
const row = (appid, minutes, last_played = "2026-12-10T20:00:00.000Z", extra = {}) => ({ appid, name: `Game ${appid}`, minutes, last_played, dismissed: false, ...extra });
const item = (id, external_id, extra = {}) => ({ id, external_id, title: `Title ${id}`, status: "in_progress", hours_played: null, updated_at: "2026-01-01T00:00:00Z", ...extra });

test("first sync records totals, logs nothing, and lifts hours to Steam's", () => {
  const plan = planSteamSync([game("10", 600), game("20", 0, null)], [], [item("a", "10", { hours_played: 2 })], "2026-12-18");
  assert.equal(plan.baseline, true);
  assert.deepEqual(plan.entries, []);
  assert.deepEqual(plan.hours, [{ itemId: "a", hours: 10 }]);
  assert.deepEqual(plan.snapshot.map((s) => [s.appid, s.minutes, s.last_played]), [["10", 600, "2026-12-17T20:00:00.000Z"], ["20", 0, null]]);
});

test("later syncs log the minutes played since, on Steam's last-played day", () => {
  const plan = planSteamSync(
    [game("10", 700, "2026-12-16T23:30:00Z"), game("20", 50), game("30", 5)],
    [row("10", 600), row("20", 50, "2026-12-17T20:00:00.000Z"), row("30", 0)],
    [item("a", "10", { hours_played: 10 }), item("b", "20"), item("c", "99")],
    "2026-12-18",
  );
  assert.equal(plan.baseline, false);
  assert.deepEqual(plan.entries, [{ itemId: "a", title: "Title a", appid: "10", key: "10:700:0", loggedOn: "2026-12-16", minutes: 100, replay: false }]);
  // 10h + 100m = 11.7h already matches Steam; game 20 is unchanged but its hours lift.
  assert.deepEqual(plan.hours, [{ itemId: "b", hours: 0.8 }]);
  assert.deepEqual(plan.snapshot.map((s) => s.appid), ["10", "30"]);
});

test("a completed game logs a replay; a game new since the baseline counts from zero", () => {
  const plan = planSteamSync([game("10", 130), game("40", 45)], [row("10", 100)], [item("a", "10", { status: "completed", hours_played: 5 }), item("d", "40")], "2026-12-18");
  assert.deepEqual(plan.entries.map((e) => [e.itemId, e.minutes, e.replay]), [["a", 30, true], ["d", 45, false]]);
});

test("more than a day between syncs splits into day-sized entries; future dates clamp to today", () => {
  const plan = planSteamSync([game("10", 100 + 3000, "2026-12-19T02:00:00Z")], [row("10", 100)], [item("a", "10")], "2026-12-18");
  assert.deepEqual(plan.entries.map((e) => [e.minutes, e.loggedOn, e.key]), [
    [MAX_ENTRY_MINUTES, "2026-12-18", "10:3100:0"], [MAX_ENTRY_MINUTES, "2026-12-18", "10:3100:1"], [120, "2026-12-18", "10:3100:2"],
  ]);
});

test("playtime never goes backwards into an entry", () => {
  const plan = planSteamSync([game("10", 50)], [row("10", 80)], [item("a", "10")], "2026-12-18");
  assert.deepEqual(plan.entries, []);
});

test("suggestions: recent, played, not dismissed, not already in the library", () => {
  const now = new Date("2026-12-18T12:00:00Z");
  const rows = [row("1", 30, "2026-12-17T10:00:00Z"), row("2", 30, "2026-12-01T10:00:00Z"), row("3", 30, "2026-12-16T10:00:00Z", { dismissed: true }),
    row("4", 0, "2026-12-17T10:00:00Z"), row("5", 30, "2026-12-18T09:00:00Z"), row("6", 30, null)];
  assert.deepEqual(steamSuggestions(rows, [{ external_id: "5", title: "Other" }], now).map((r) => r.appid), ["1"]);
  // Already in the library under another id, matched by title.
  assert.deepEqual(steamSuggestions(rows, [{ external_id: "tt1", title: "GAME 1" }], now).map((r) => r.appid), ["5"]);
});

test("sync summary names one game or counts several", () => {
  assert.equal(syncSummary([]), null);
  assert.equal(syncSummary([{ title: "Hades", minutes: 100 }]), "Steam: logged 1h 40m of Hades");
  assert.equal(syncSummary([{ title: "Hades", minutes: 1440 }, { title: "Hades", minutes: 20 }]), "Steam: logged 24h 20m of Hades");
  assert.equal(syncSummary([{ title: "Hades", minutes: 30 }, { title: "Portal", minutes: 30 }]), "Steam: logged 1h across 2 games");
});

test("titles match across sources: case, punctuation, roman numerals, editions", () => {
  assert.equal(baseTitle("Baldur's Gate III"), baseTitle("Baldur’s Gate 3"));
  assert.equal(baseTitle("DARK SOULS™: REMASTERED"), baseTitle("Dark Souls"));
  assert.notEqual(baseTitle("Portal 2"), baseTitle("Portal"));
});

test("first sync logs the last two weeks; later syncs don't repeat it", () => {
  const games = [game("10", 600, "2026-12-15T20:00:00Z", "Hades", 90), game("20", 300, "2026-12-01T20:00:00Z", "Celeste", 0)];
  const lib = [item("a", "10", { hours_played: 2 }), item("b", "20")];
  const first = planSteamSync(games, [], lib, "2026-12-18");
  assert.deepEqual(first.entries.map((e) => [e.itemId, e.minutes, e.loggedOn, e.key]), [["a", 90, "2026-12-15", "10:recent:600:0"]]);
  assert.deepEqual(first.hours, [{ itemId: "a", hours: 10 }, { itemId: "b", hours: 5 }]);
  const again = planSteamSync(games, [row("10", 600, "2026-12-15T20:00:00.000Z"), row("20", 300, "2026-12-01T20:00:00.000Z")], lib, "2026-12-18");
  assert.deepEqual(again.entries, []);
});

test("a game added from IMDb matches its Steam twin by title, only when unambiguous", () => {
  const games = [game("1086940", 3000, "2026-12-17T20:00:00Z", "Baldur's Gate 3"), game("7", 60, "2026-12-17T20:00:00Z", "Doom"), game("8", 60, "2026-12-17T20:00:00Z", "DOOM")];
  const lib = [item("bg", "tt8000000", { title: "Baldur's Gate III", hours_played: 12 }), item("d", "tt1", { title: "Doom" }), item("p", "620", { title: "Portal 2" })];
  const plan = planSteamSync(games, [row("1086940", 2900), row("7", 0), row("8", 0)], lib, "2026-12-18");
  assert.deepEqual(plan.entries.map((e) => [e.itemId, e.minutes]), [["bg", 100]]);
  assert.deepEqual(plan.hours, [{ itemId: "bg", hours: 50 }]);
});

test("import: everything not in the library, with a status from when it was last played", () => {
  const now = new Date("2026-12-18T12:00:00Z");
  const rows = [
    { appid: "1", name: "Recent", minutes: 120, last_played: "2026-12-10T10:00:00Z" },
    { appid: "2", name: "Old Favourite", minutes: 6000, last_played: "2025-03-01T10:00:00Z" },
    { appid: "3", name: "Never Played", minutes: 0, last_played: null },
    { appid: "4", name: "Already Here", minutes: 50, last_played: "2026-12-10T10:00:00Z" },
    { appid: "5", name: "Elden Ring", minutes: 50, last_played: "2026-12-10T10:00:00Z" },
  ];
  const plan = planSteamImport(rows, [{ external_id: "4", title: "x" }, { external_id: "tt9", title: "ELDEN RING" }], now);
  assert.deepEqual(plan.map((g) => [g.appid, g.status]), [["2", "on_hold"], ["1", "in_progress"], ["3", "backlog"]]);
});

test("auto-pause: Playing games idle on Steam and in Backlog move to Paused; played again comes back", () => {
  const now = new Date("2026-12-18T12:00:00Z");
  const games = [
    game("1", 600, "2026-11-01T20:00:00Z"), // idle 47 days
    game("2", 600, "2026-11-30T20:00:00Z"), // played 18 days ago
    game("3", 600, "2026-11-01T20:00:00Z"), // idle, but resumed in Backlog last week
    game("4", 600, "2026-11-01T20:00:00Z"), // idle, already paused
    game("5", 600, "2026-11-01T20:00:00Z", "Console Game"), // idle; added from IMDb
    game("6", 700, "2026-12-17T20:00:00Z"), // paused, played again
    game("7", 0, null), // never played on Steam
  ];
  const previous = games.map((g) => row(g.appid, g.appid === "6" ? 600 : g.minutes));
  const lib = [item("a", "1"), item("b", "2"), item("c", "3", { updated_at: "2026-12-12T09:00:00Z" }), item("d", "4", { status: "on_hold" }),
    item("e", "tt5", { title: "Console Game" }), item("f", "6", { status: "on_hold" }), item("g", "7")];
  const month = planSteamSync(games, previous, lib, "2026-12-18", { pauseAfterDays: 30, now });
  assert.deepEqual(month.pause.map((p) => p.itemId), ["a"]);
  assert.deepEqual(month.resume.map((r) => r.itemId), ["f"]);
  const fortnight = planSteamSync(games, previous, lib, "2026-12-18", { pauseAfterDays: 14, now });
  // 18 days idle pauses at 2 weeks, not at a month; c was touched in Backlog 6 days ago either way.
  assert.deepEqual(fortnight.pause.map((p) => p.itemId), ["a", "b"]);
  assert.deepEqual(planSteamSync(games, previous, lib, "2026-12-18", { pauseAfterDays: null, now }).pause, []);
});

test("sync summary adds pauses and returns to Playing", () => {
  assert.equal(syncSummary([], { paused: ["Hades"], pauseAfterDays: 30 }), "Steam: paused Hades (not played in a month)");
  assert.equal(
    syncSummary([{ title: "Celeste", minutes: 45 }], { paused: ["A", "B"], resumed: ["Celeste"], pauseAfterDays: 14 }),
    "Steam: logged 45m of Celeste; Celeste back to Playing; paused 2 games (not played in 2 weeks)",
  );
  assert.equal(syncSummary([{ title: "Hades", minutes: 60 }], { recent: true }), "Steam: logged 1h of Hades from the last two weeks");
});

test("the game played last is logged last, so it ends up most recent", () => {
  const plan = planSteamSync(
    [game("10", 160, "2026-12-18T20:00:00Z"), game("20", 1600, "2026-12-16T20:00:00Z"), game("30", 30, "2026-12-17T20:00:00Z")],
    [row("10", 100), row("20", 100), row("30", 0)],
    [item("a", "10"), item("b", "20"), item("c", "30")],
    "2026-12-18",
  );
  assert.deepEqual(plan.entries.map((e) => [e.itemId, e.minutes]), [["b", 1440], ["b", 60], ["c", 30], ["a", 60]]);
});

test("the library puts recently played games first, then recently added", () => {
  const library = [
    { ...item("new", "1"), created_at: "2026-12-10T00:00:00Z" },
    { ...item("old-never", "2"), created_at: "2026-01-02T00:00:00Z" },
    { ...item("old-played", "3"), created_at: "2026-01-01T00:00:00Z" },
    { ...item("by-title", "tt9", { title: "Hollow Knight" }), created_at: "2025-01-01T00:00:00Z" },
    { ...item("added-after", "5"), created_at: "2026-12-01T00:00:00Z" },
  ];
  const played = lastPlayedByItem([
    { appid: "3", name: "Three", last_played: "2026-12-20T10:00:00+00:00" },
    { appid: "99", name: "Hollow Knight\u2122", last_played: "2026-12-19T10:00:00+00:00" },
    { appid: "5", name: "Five", last_played: "2020-01-01T00:00:00+00:00" },
    { appid: "2", name: "Two", last_played: null },
    { appid: "77", name: "Not in the library", last_played: "2026-12-21T00:00:00+00:00" },
  ], library);
  assert.deepEqual([...played.keys()].sort(), ["added-after", "by-title", "old-played"]);
  assert.deepEqual(sortByRecentPlay(library, played).map((i) => i.id), ["old-played", "by-title", "new", "added-after", "old-never"]);
  assert.deepEqual(sortByRecentPlay(library, new Map()).map((i) => i.id), ["new", "added-after", "old-never", "old-played", "by-title"], "no Steam data: by date added");
});
