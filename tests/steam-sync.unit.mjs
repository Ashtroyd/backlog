import assert from "node:assert/strict";
import { test } from "node:test";
import ts from "typescript";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/lib/steam-sync.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { planSteamSync, steamSuggestions, syncSummary, MAX_ENTRY_MINUTES } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`);

const unix = (iso) => Date.parse(iso) / 1000;
const game = (appid, minutes, lastPlayed = "2026-12-17T20:00:00Z", name = `Game ${appid}`) => ({ appid, name, minutes, lastPlayed: lastPlayed ? unix(lastPlayed) : 0 });
const row = (appid, minutes, last_played = "2026-12-10T20:00:00.000Z", extra = {}) => ({ appid, name: `Game ${appid}`, minutes, last_played, dismissed: false, ...extra });
const item = (id, external_id, extra = {}) => ({ id, external_id, title: `Title ${id}`, status: "in_progress", hours_played: null, ...extra });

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
  assert.deepEqual(steamSuggestions(rows, new Set(["5"]), now).map((r) => r.appid), ["1"]);
});

test("sync summary names one game or counts several", () => {
  assert.equal(syncSummary([]), null);
  assert.equal(syncSummary([{ title: "Hades", minutes: 100 }]), "Steam: logged 1h 40m of Hades");
  assert.equal(syncSummary([{ title: "Hades", minutes: 1440 }, { title: "Hades", minutes: 20 }]), "Steam: logged 24h 20m of Hades");
  assert.equal(syncSummary([{ title: "Hades", minutes: 30 }, { title: "Portal", minutes: 30 }]), "Steam: logged 1h across 2 games");
});
