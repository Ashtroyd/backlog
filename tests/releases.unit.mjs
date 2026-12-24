import assert from "node:assert/strict";
import { test } from "node:test";
import ts from "typescript";
import { readFile } from "node:fs/promises";

async function compiled(path, replacements = []) {
  const source = await readFile(new URL(path, import.meta.url), "utf8");
  let code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  for (const [from, to] of replacements) code = code.replaceAll(from, to);
  return `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`;
}
const lib = await compiled("../src/lib/releases.ts");
const dates = await compiled("../src/lib/episode-data.ts");
const episodes = await compiled("../src/lib/server/episode-sources.ts", [["../episode-data", dates]]);
const sources = await compiled("../src/lib/server/release-sources.ts", [["./episode-sources", episodes]]);
const { buildCalendar, canHaveRelease, dayHeading, localDay, releaseDay, validReleaseId, addDays } = await import(lib);
const { fetchReleases, parseSteamDate, tvmazeReleases, wikidataReleases } = await import(sources);
const { GET } = await import(await compiled("../src/app/api/releases/route.ts", [["@/lib/releases", lib], ["@/lib/server/release-sources", sources]]));

const NOW = Date.parse("2026-12-21T12:00:00Z");
const response = (data, status = 200) => Response.json(data, { status });
const item = (id, media_type, external_id, extra = {}) => ({ id, media_type, external_id, title: id, cover_url: null, status: "in_progress", release_year: 2026, ...extra });
const rel = (type, externalId, extra) => ({ type, externalId, at: null, date: null, vague: null, vagueFrom: null, season: null, episode: null, premiere: false, finale: false, region: null, ...extra });

test("only titles that can still have a release are looked up", () => {
  const can = (media_type, status, release_year = 2020, external_id = media_type === "movie" ? "tt1234567" : "12") =>
    canHaveRelease(item("x", media_type, external_id, { status, release_year }), 2026);
  assert.equal(can("series", "completed"), true, "a finished series can get a new season");
  assert.equal(can("series", "dropped"), false);
  assert.equal(can("anime", "completed"), false);
  assert.equal(can("anime", "on_hold"), true);
  assert.equal(can("movie", "backlog", 2020), false);
  assert.equal(can("movie", "backlog", 2025), true);
  assert.equal(can("movie", "completed", 2027), false);
  assert.equal(can("game", "backlog", null), true);
  assert.equal(can("game", "in_progress", null), false);
  assert.equal(can("series", "in_progress", 2026, "manual-1"), false);
});

test("ids are checked per type", () => {
  assert.equal(validReleaseId("movie", "tt0111161"), true);
  assert.equal(validReleaseId("movie", '1" } evil'), false);
  assert.equal(validReleaseId("series", "tt0111161"), false);
  assert.equal(validReleaseId("anime", "kitsu:42"), true);
  assert.equal(validReleaseId("game", "tt0111161"), true);
});

test("TVMaze: real air times stay exact, streaming days stay days, premieres and finales are marked", () => {
  const out = tvmazeReleases("1", { _embedded: {
    episodes: [
      { season: 2, number: 1, airdate: "2027-01-03", airtime: "21:00", airstamp: "2027-01-04T02:00:00+00:00" },
      { season: 2, number: 8, airdate: "2027-02-21", airtime: "", airstamp: "2027-02-21T12:00:00+00:00" },
      { season: 2, number: null, airdate: "2027-02-22", airtime: "", airstamp: null },
      { season: 2, number: 9, airdate: "", airtime: "", airstamp: null },
    ],
    seasons: [{ number: 2, episodeOrder: 8 }, { number: 3, episodeOrder: null, premiereDate: "2027-06-01" }],
  } });
  assert.deepEqual(out.map((r) => [r.season, r.episode, r.at, r.date, r.premiere, r.finale]), [
    [2, 1, "2027-01-04T02:00:00.000Z", null, true, false],
    [2, 8, null, "2027-02-21", false, true],
    [3, null, null, "2027-06-01", true, false],
  ]);
  assert.throws(() => tvmazeReleases("1", []));
});

test("Steam's free-text dates keep their own precision", () => {
  const day = (s) => parseSteamDate(s).date;
  assert.equal(day("12 Mar, 2027"), "2027-03-12");
  assert.equal(day("Mar 5, 2027"), "2027-03-05");
  assert.equal(day("31 Feb, 2027"), null);
  assert.deepEqual(parseSteamDate("March 2027"), { date: null, vague: "March 2027", vagueFrom: "2027-03-01" });
  assert.deepEqual(parseSteamDate("Q3 2027"), { date: null, vague: "Q3 2027", vagueFrom: "2027-07-01" });
  assert.deepEqual(parseSteamDate("2027"), { date: null, vague: "2027", vagueFrom: "2027-01-01" });
  for (const s of ["Coming soon", "To be announced", ""]) assert.deepEqual(parseSteamDate(s), { date: null, vague: "No date yet", vagueFrom: null });
});

test("Steam: upcoming, long-out and hidden games; one failure doesn't sink the rest", async () => {
  const data = {
    1: { success: true, data: { release_date: { coming_soon: true, date: "Q1 2027" } } },
    2: { success: true, data: { release_date: { coming_soon: false, date: "9 Jul, 2013" } } },
    3: { success: false },
  };
  const out = await fetchReleases("game", ["1", "2", "3", "4"], async (url) => {
    const id = new URL(url).searchParams.get("appids");
    return id === "4" ? response({}, 429) : response({ [id]: data[id] });
  }, NOW);
  assert.deepEqual(out.releases.map((r) => [r.externalId, r.vague]), [["1", "Q1 2027"]]);
  assert.deepEqual(out.failed, ["4"]);
});

test("AniList: exact times, finale, start-date fallback, and finished shows skipped", async () => {
  const calls = [];
  const out = await fetchReleases("anime", ["10", "20", "30", "40"], async (url, init) => {
    assert.equal(url, "https://graphql.anilist.co");
    const { variables } = JSON.parse(init.body);
    calls.push(variables);
    if (calls.length === 1) return response({ data: { Page: { media: [
      { id: 1, idMal: 10, episodes: 12, status: "RELEASING", startDate: null },
      { id: 2, idMal: 20, episodes: 12, status: "FINISHED", startDate: null },
      { id: 3, idMal: 30, episodes: null, status: "NOT_YET_RELEASED", startDate: { year: 2027, month: 4, day: null } },
      { id: 4, idMal: 40, episodes: null, status: "NOT_YET_RELEASED", startDate: { year: 2027, month: 1, day: 9 } },
    ] } } });
    return response({ data: { Page: { pageInfo: { hasNextPage: false }, airingSchedules: [
      { mediaId: 1, episode: 12, airingAt: Date.parse("2026-12-26T15:30:00Z") / 1000 },
    ] } } });
  }, NOW);
  assert.deepEqual(calls[1].ids, [1, 3, 4]);
  assert.deepEqual(out.failed, []);
  assert.deepEqual(out.releases.map((r) => [r.externalId, r.at ?? r.date ?? r.vague, r.premiere, r.finale]), [
    ["10", "2026-12-26T15:30:00.000Z", false, true],
    ["30", "April 2027", true, false],
    ["40", "2027-01-09", true, false],
  ]);
});

test("Wikidata: UK date first, then US, exact days over rough ones", () => {
  const row = (id, date, precision, place) => ({ id: { value: id }, date: { value: `${date}T00:00:00Z` }, precision: { value: String(precision) }, ...(place ? { place: { value: `http://www.wikidata.org/entity/${place}` } } : {}) });
  const out = wikidataReleases("movie", [
    row("tt1", "2027-03-05", 11, "Q30"), row("tt1", "2027-03-12", 11, "Q145"), row("tt1", "2027-03-01", 11, "Q142"),
    row("tt2", "2027-05-01", 11, "Q30"), row("tt2", "2027-04-01", 10, "Q145"),
    row("tt3", "2027-06-01", 10), row("tt4", "2028-01-01", 9), row("tt5", "1900-01-01", 7),
  ]);
  assert.deepEqual(out.map((r) => [r.externalId, r.date ?? r.vague, r.region]), [
    ["tt1", "2027-03-12", "UK"], ["tt2", "2027-05-01", "US"], ["tt3", "June 2027", null], ["tt4", "2028", null],
  ]);
});

test("rough film dates that have gone by are dropped", async () => {
  const row = (id, date, precision) => ({ id: { value: id }, date: { value: `${date}T00:00:00Z` }, precision: { value: precision } });
  const out = await fetchReleases("movie", ["tt11111", "tt22222", "tt33333", "tt44444"], async (url) => {
    assert.match(decodeURIComponent(url), /VALUES \?id \{ "tt11111" "tt22222"/);
    return response({ results: { bindings: [row("tt11111", "2026-05-01", "10"), row("tt22222", "2026-01-01", "9"), row("tt33333", "2026-12-01", "10"), row("tt44444", "2026-03-01", "11")] } });
  }, NOW);
  assert.deepEqual(out.releases.map((r) => r.vague), ["2026", "December 2026"]);
});

test("one-off releases are kept however far off; weekly episodes stop after six months", async () => {
  const film = (id, date) => ({ id: { value: id }, date: { value: `${date}T00:00:00Z` }, precision: { value: "11" } });
  const films = await fetchReleases("movie", ["tt11111", "tt22222", "tt33333"], async () =>
    response({ results: { bindings: [film("tt11111", "2027-12-17"), film("tt22222", "2208-02-17"), film("tt33333", "2020-01-01")] } }), NOW);
  assert.deepEqual(films.releases.map((r) => r.date), ["2027-12-17"], "typos and long-past films are dropped");
  const show = await fetchReleases("series", ["1"], async () => response({ _embedded: {
    episodes: [["2027-01-08", 1, 2], ["2027-09-10", 1, 30], ["2027-10-01", 2, 1]].map(([airdate, season, number]) => ({ season, number, airdate, airtime: "" })), seasons: [],
  } }), NOW);
  assert.deepEqual(show.releases.map((r) => [r.season, r.episode]), [[1, 2], [2, 1]]);
});

test("a whole season on one day is one entry; the same show twice in a week is two", () => {
  const { days } = buildCalendar(
    [1, 2, 3].map((n) => rel("series", "1", { date: "2027-01-10", season: 2, episode: n, premiere: n === 1, finale: n === 3 }))
      .concat(rel("series", "1", { date: "2027-01-12", season: 3, episode: 1, premiere: true }), rel("series", "99", { date: "2027-01-10", season: 1, episode: 1 })),
    [item("show", "series", "1")],
  );
  assert.deepEqual(days.map((d) => [d.date, d.events.map((e) => [e.detail, e.premiere, e.finale])]), [
    ["2027-01-10", [["S2 E1–3", true, true]]], ["2027-01-12", [["S3 E1", true, false]]],
  ]);
});

test("days sort timed entries first; vague dates go in their own list, soonest first", () => {
  const at = new Date(2027, 0, 10, 21, 0).toISOString();
  const { days, vague } = buildCalendar(
    [rel("movie", "tt1", { date: "2027-01-10" }), rel("anime", "5", { at, episode: 4 }), rel("game", "7", { vague: "No date yet" }), rel("game", "8", { vague: "March 2027", vagueFrom: "2027-03-01" })],
    [item("Film", "movie", "tt1"), item("Anime", "anime", "5"), item("A", "game", "7"), item("B", "game", "8")],
  );
  assert.deepEqual(days[0].events.map((e) => [e.item.title, e.detail]), [["Anime", "Episode 4"], ["Film", "Out"]]);
  assert.deepEqual(vague.map((v) => v.label), ["March 2027", "No date yet"]);
});

test("moments land on the viewer's own day; plain days never move", () => {
  const late = new Date(2027, 0, 10, 23, 45);
  assert.equal(releaseDay(rel("series", "1", { at: late.toISOString() })), "2027-01-10");
  assert.equal(releaseDay(rel("series", "1", { date: "2027-01-10" })), "2027-01-10");
  assert.equal(localDay(late), "2027-01-10");
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(dayHeading("2026-12-21", "2026-12-21"), "Today");
  assert.equal(dayHeading("2027-01-01", "2026-12-31"), "Tomorrow");
  assert.match(dayHeading("2027-01-05", "2026-12-31"), /2027/);
});

test("route rejects bad batches and only caches complete answers", async (t) => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  for (const q of ["", "type=book&ids=1", "type=toString&ids=1", "type=series&ids=", "type=series&ids=1,abc", `type=series&ids=${Array.from({ length: 11 }, (_, i) => i + 1)}`]) {
    assert.equal((await GET(new Request(`https://example.test/api/releases?${q}`))).status, 400, q);
  }
  globalThis.fetch = async () => response({ _embedded: { episodes: [], seasons: [] } });
  const ok = await GET(new Request("https://example.test/api/releases?type=series&ids=1,1,2"));
  assert.match(ok.headers.get("cache-control"), /s-maxage/);
  globalThis.fetch = async () => response({}, 500);
  const partial = await GET(new Request("https://example.test/api/releases?type=series&ids=1"));
  assert.equal(partial.headers.get("cache-control"), "no-store");
  assert.deepEqual((await partial.json()).failed, ["1"]);
});
