import assert from "node:assert/strict";
import { test } from "node:test";
import ts from "typescript";
import { readFile } from "node:fs/promises";

async function load(path) {
  const source = await readFile(new URL(path, import.meta.url), "utf8");
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`);
}
const { unsubscribeToken, readUnsubscribeToken } = await load("../src/lib/server/email-tokens.ts");
const { yearRecapEmail, recapStats, recapTypes } = await load("../src/lib/server/year-recap-email.ts");

const USER = "11111111-1111-4111-8111-111111111111";

test("unsubscribe tokens round-trip and reject tampering or the wrong secret", () => {
  const t = unsubscribeToken(USER, "year_recap", "s3cret");
  assert.deepEqual(readUnsubscribeToken(t, "s3cret"), { userId: USER, kind: "year_recap" });
  assert.equal(readUnsubscribeToken(t, "other"), null);
  assert.equal(readUnsubscribeToken(t, ""), null);
  const forged = `${Buffer.from(`${USER}.weekly_digest`).toString("base64url")}.${t.split(".")[1]}`;
  assert.equal(readUnsubscribeToken(forged, "s3cret"), null);
  assert.equal(readUnsubscribeToken("garbage", "s3cret"), null);
  assert.match(t, /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
});

const story = {
  year: 2026, activity: 40,
  finished: [{ title: "A" }, { title: "B" }, { title: "C" }],
  byType: { game: 1, movie: 2, series: 0, anime: 0 },
  byMonth: Array(12).fill(0), busiestMonth: null,
  hoursLogged: null, hoursOnFinishedGames: 41.6, episodesWatched: 1, activeDays: 30, busiestDay: null,
  averageRating: 4, topRated: [{ title: "Zelda <BotW> & co", rating: 5 }, { title: "Dune", rating: 4.5 }],
  topGenres: [{ genre: "RPG", count: 2 }], first: null, last: null,
};

test("recap stats skip zeroes, pluralise and fall back to finished-game hours", () => {
  assert.deepEqual(recapStats(story), ["3 things finished", "42 hours played", "1 episode", "30 active days"]);
  assert.equal(recapTypes(story), "1 game · 2 films");
  assert.deepEqual(recapStats({ ...story, finished: [], hoursOnFinishedGames: 0, episodesWatched: 0, activeDays: 0 }), []);
});

test("year recap email escapes titles and carries both links", () => {
  const mail = yearRecapEmail({ story, name: "Sam Smith", yearUrl: "https://x.test/year?y=2026", unsubscribeUrl: "https://x.test/api/email/unsubscribe?t=abc" });
  assert.equal(mail.subject, "Your 2026 in Backlog");
  assert.match(mail.html, /Zelda &lt;BotW&gt; &amp; co/);
  assert.doesNotMatch(mail.html, /<BotW>/);
  assert.match(mail.html, /href="https:\/\/x\.test\/year\?y=2026"/);
  assert.match(mail.html, /unsubscribe\?t=abc/);
  assert.match(mail.text, /^Hi Sam, here's your 2026 in Backlog\./);
  assert.match(mail.text, /Zelda <BotW> & co — 5\/5/);
  assert.match(mail.text, /Stop year-in-review emails: https:\/\/x\.test/);
  assert.equal(yearRecapEmail({ story, name: null, yearUrl: "u", unsubscribeUrl: "v", preview: true }).subject, "[Preview] Your 2026 in Backlog");
});
