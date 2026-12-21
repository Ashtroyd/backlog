import type { Release } from "../releases";
import type { MediaType } from "../types";
import { fetchEpisodeAvailability } from "./episode-sources";

/**
 * Release dates from the same keyless sources the library uses: TVMaze for
 * series, AniList for anime (it has exact air times), Steam for games, and
 * Wikidata for anything stored under an IMDb id. Dates keep the precision the
 * source gave: a moment, a day, or "March 2027" — never a made-up time.
 */

type Fetcher = typeof fetch;
type Window = { from: number; to: number };
export type ReleaseResult = { releases: Release[]; failed: string[] };

const DAY = 86_400_000;
const REVALIDATE = 21_600;

/** From the start of last month (so every time zone's "this month" is whole) to six months on. */
export function releaseWindow(now = Date.now()): Window {
  const d = new Date(now);
  return { from: Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1), to: now + 183 * DAY };
}

function release(type: MediaType, externalId: string, fields: Partial<Release>): Release {
  return {
    type, externalId, at: null, date: null, vague: null, vagueFrom: null,
    season: null, episode: null, premiere: false, finale: false, region: null, ...fields,
  };
}

const isDay = (value: unknown): value is string =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value));

/** The window's end only limits weekly episodes: a film, game or new season dated next autumn still counts. */
function inWindow(r: Release, w: Window): boolean {
  // Sources hold the odd typo ("2208"), so nothing is believed past five years.
  const to = r.type === "movie" || r.type === "game" || r.premiere ? w.from + 5 * 365 * DAY : w.to;
  if (r.at) { const t = Date.parse(r.at); return t >= w.from && t <= to; }
  if (r.date) { const t = Date.parse(r.date); return t >= w.from - DAY && t <= to; }
  return r.vague != null;
}

async function json<T>(fetcher: Fetcher, url: string, init: RequestInit = {}, timeout = 8000): Promise<T> {
  const response = await fetcher(url, {
    ...init,
    headers: { Accept: "application/json", ...init.headers },
    next: { revalidate: REVALIDATE },
    signal: AbortSignal.timeout(timeout),
  });
  if (!response.ok) throw new Error(`http_${response.status}`);
  return response.json() as Promise<T>;
}

/* ---------- series: TVMaze ---------- */

type MazeEpisode = { season?: number; number?: number | null; airdate?: string; airtime?: string; airstamp?: string | null };
type MazeSeason = { number?: number; episodeOrder?: number | null; premiereDate?: string | null };

export function tvmazeReleases(
  id: string,
  show: { _embedded?: { episodes?: MazeEpisode[]; seasons?: MazeSeason[] } },
): Release[] {
  const episodes = show?._embedded?.episodes;
  if (!Array.isArray(episodes)) throw new Error("invalid_payload");
  const seasons = Array.isArray(show._embedded?.seasons) ? show._embedded!.seasons! : [];
  const order = new Map(seasons.map((s) => [s.number, s.episodeOrder ?? null]));
  const out: Release[] = [];
  const listed = new Set<number>();
  for (const e of episodes) {
    if (!Number.isSafeInteger(e.season) || !Number.isSafeInteger(e.number)) continue;
    listed.add(e.season!);
    // Streaming shows have no air time; TVMaze then stamps noon UTC, which
    // would show up as a time nobody announced. Keep those as a plain day.
    const timed = !!e.airtime && !!e.airstamp && Number.isFinite(Date.parse(e.airstamp));
    if (!timed && !isDay(e.airdate)) continue;
    out.push(release("series", id, {
      ...(timed ? { at: new Date(e.airstamp!).toISOString() } : { date: e.airdate! }),
      season: e.season!, episode: e.number!,
      premiere: e.number === 1,
      finale: order.get(e.season) != null && e.number === order.get(e.season),
    }));
  }
  // A season can have a premiere date before its episodes are listed.
  for (const s of seasons) {
    if (Number.isSafeInteger(s.number) && !listed.has(s.number!) && isDay(s.premiereDate)) {
      out.push(release("series", id, { date: s.premiereDate, season: s.number!, premiere: true }));
    }
  }
  return out;
}

/* ---------- games: Steam ---------- */

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const monthIndex = (name: string) => name.length < 3 ? -1 : MONTHS.findIndex((m) => m.startsWith(name.toLowerCase()));
const pad = (n: number) => String(n).padStart(2, "0");

/** Steam's free-text dates: "12 Mar, 2027", "Mar 12, 2027", "March 2027", "Q1 2027", "2027", "Coming soon". */
export function parseSteamDate(text: string): Pick<Release, "date" | "vague" | "vagueFrom"> {
  const s = text.trim();
  const full = s.match(/^(\d{1,2}) ([A-Za-z]+),? (\d{4})$/) ?? s.match(/^([A-Za-z]+) (\d{1,2}),? (\d{4})$/);
  if (full) {
    const dayFirst = /^\d/.test(full[1]);
    const day = Number(dayFirst ? full[1] : full[2]);
    const month = monthIndex(dayFirst ? full[2] : full[1]);
    const date = `${full[3]}-${pad(month + 1)}-${pad(day)}`;
    if (month >= 0 && isDay(date) && new Date(date).getUTCDate() === day) return { date, vague: null, vagueFrom: null };
  }
  const month = s.match(/^([A-Za-z]+),? (\d{4})$/);
  if (month && monthIndex(month[1]) >= 0) {
    const m = monthIndex(month[1]);
    return { date: null, vague: `${MONTHS[m][0].toUpperCase()}${MONTHS[m].slice(1)} ${month[2]}`, vagueFrom: `${month[2]}-${pad(m + 1)}-01` };
  }
  const quarter = s.match(/^Q([1-4]) (\d{4})$/i);
  if (quarter) return { date: null, vague: `Q${quarter[1]} ${quarter[2]}`, vagueFrom: `${quarter[2]}-${pad(Number(quarter[1]) * 3 - 2)}-01` };
  if (/^\d{4}$/.test(s)) return { date: null, vague: s, vagueFrom: `${s}-01-01` };
  return { date: null, vague: "No date yet", vagueFrom: null };
}

async function steamReleases(id: string, fetcher: Fetcher): Promise<Release[]> {
  const payload = await json<Record<string, { success?: boolean; data?: { release_date?: { coming_soon?: boolean; date?: string } } }>>(
    fetcher, `https://store.steampowered.com/api/appdetails?appids=${id}&filters=release_date&cc=GB&l=english`);
  const info = payload?.[id];
  if (!info) throw new Error("invalid_payload");
  // Delisted or hidden in this region: nothing to show, not a failure.
  const when = info.success ? info.data?.release_date : undefined;
  if (!when) return [];
  const parsed = parseSteamDate(when.date ?? "");
  // Already out with only a rough date: nothing left to wait for.
  if (!when.coming_soon && !parsed.date) return [];
  return [release("game", id, parsed)];
}

/* ---------- anime: AniList ---------- */

const ANILIST = "https://graphql.anilist.co";
type AniMedia = {
  id: number; idMal: number | null; episodes: number | null; status: string | null;
  startDate: { year: number | null; month: number | null; day: number | null } | null;
};
type AniSlot = { mediaId: number; episode: number; airingAt: number };

async function anilist<T>(fetcher: Fetcher, query: string, variables: object): Promise<T> {
  const body = await json<{ data?: T | null }>(fetcher, ANILIST, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query, variables }),
  }, 10_000);
  if (!body?.data) throw new Error("invalid_payload");
  return body.data;
}

export async function anilistReleases(ids: string[], w: Window, fetcher: Fetcher): Promise<Release[]> {
  const { Page } = await anilist<{ Page: { media: AniMedia[] } }>(fetcher,
    `query ($ids: [Int]) { Page(perPage: 50) { media(idMal_in: $ids, type: ANIME) { id idMal episodes status startDate { year month day } } } }`,
    { ids: ids.map(Number) });
  const media = Page.media.filter((m) => m.idMal != null);
  // Finished shows can't have anything coming; skip them to keep this to one more request.
  const live = new Map(media.filter((m) => m.status !== "FINISHED" && m.status !== "CANCELLED").map((m) => [m.id, m]));
  const out: Release[] = [];
  const scheduled = new Set<number>();
  if (live.size) {
    // Whole hours, so repeat requests share a cache entry.
    const hour = (ms: number) => Math.floor(ms / 3_600_000) * 3600;
    for (let page = 1; page <= 6; page++) {
      const data = await anilist<{ Page: { pageInfo: { hasNextPage: boolean }; airingSchedules: AniSlot[] } }>(fetcher,
        `query ($ids: [Int], $from: Int, $to: Int, $page: Int) { Page(page: $page, perPage: 50) { pageInfo { hasNextPage } airingSchedules(mediaId_in: $ids, airingAt_greater: $from, airingAt_lesser: $to, sort: TIME) { mediaId episode airingAt } } }`,
        { ids: [...live.keys()].sort((a, b) => a - b), from: hour(w.from), to: hour(w.to), page });
      for (const slot of data.Page.airingSchedules) {
        const m = live.get(slot.mediaId);
        if (!m) continue;
        scheduled.add(m.id);
        out.push(release("anime", String(m.idMal), {
          at: new Date(slot.airingAt * 1000).toISOString(), episode: slot.episode,
          premiere: slot.episode === 1, finale: m.episodes != null && slot.episode === m.episodes,
        }));
      }
      if (!data.Page.pageInfo.hasNextPage) break;
    }
  }
  // Announced but not scheduled yet: fall back to its start date.
  for (const m of live.values()) {
    if (scheduled.has(m.id) || m.status !== "NOT_YET_RELEASED") continue;
    const { year, month, day } = m.startDate ?? {};
    const id = String(m.idMal);
    if (year && month && day) out.push(release("anime", id, { date: `${year}-${pad(month)}-${pad(day)}`, episode: 1, premiere: true }));
    else if (year && month) {
      const name = MONTHS[month - 1];
      out.push(release("anime", id, { vague: `${name[0].toUpperCase()}${name.slice(1)} ${year}`, vagueFrom: `${year}-${pad(month)}-01`, premiere: true }));
    } else out.push(release("anime", id, { vague: year ? String(year) : "No date yet", vagueFrom: year ? `${year}-01-01` : null, premiere: true }));
  }
  return out;
}

/** Anime stored under a Kitsu id only has its next episode's day. */
async function kitsuReleases(id: string, fetcher: Fetcher): Promise<Release[]> {
  const { availability } = await fetchEpisodeAvailability("anime", id, fetcher);
  if (!availability?.nextAirAt) return [];
  return [release("anime", id, { date: availability.nextAirAt.slice(0, 10), episode: availability.aired + 1, premiere: availability.aired === 0 })];
}

/* ---------- films (and console games): Wikidata by IMDb id ---------- */

type Binding = { id?: { value: string }; date?: { value: string }; precision?: { value: string }; place?: { value: string } };

/** One date per title: the UK's if known, then the US's, then the earliest anywhere; exact days beat vague ones. */
export function wikidataReleases(type: "movie" | "game", rows: Binding[]): Release[] {
  const byId = new Map<string, { date: string; precision: number; region: Release["region"]; rank: number }[]>();
  for (const row of rows) {
    const id = row.id?.value;
    const date = row.date?.value.slice(0, 10);
    const precision = Number(row.precision?.value);
    if (!id || !isDay(date) || !(precision >= 9 && precision <= 11)) continue;
    const place = row.place?.value.split("/").pop();
    const region = place === "Q145" ? "UK" : place === "Q30" ? "US" : null;
    const rank = region === "UK" ? 0 : region === "US" ? 1 : 2;
    byId.set(id, [...(byId.get(id) ?? []), { date, precision, region, rank }]);
  }
  return [...byId].map(([id, dates]) => {
    const best = dates.sort((a, b) => b.precision - a.precision || a.rank - b.rank || a.date.localeCompare(b.date))[0];
    if (best.precision === 11) return release(type, id, { date: best.date, region: best.region });
    const [year, month] = best.date.split("-");
    const name = MONTHS[Number(month) - 1];
    return release(type, id, best.precision === 10
      ? { vague: `${name[0].toUpperCase()}${name.slice(1)} ${year}`, vagueFrom: `${year}-${month}-01`, region: best.region }
      : { vague: year, vagueFrom: `${year}-01-01`, region: best.region });
  });
}

async function imdbReleases(type: "movie" | "game", ids: string[], w: Window, fetcher: Fetcher): Promise<Release[]> {
  const query = `SELECT ?id ?date ?precision ?place WHERE {
  VALUES ?id { ${ids.map((id) => `"${id}"`).join(" ")} }
  ?work wdt:P345 ?id; p:P577 ?s.
  ?s psv:P577 [ wikibase:timeValue ?date; wikibase:timePrecision ?precision ].
  MINUS { ?s wikibase:rank wikibase:DeprecatedRank }
  OPTIONAL { ?s pq:P291 ?place }
}`;
  const data = await json<{ results?: { bindings?: Binding[] } }>(fetcher,
    `https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(query)}`,
    { headers: { Accept: "application/sparql-results+json", "User-Agent": "release-calendar/1.0" } }, 12_000);
  if (!Array.isArray(data?.results?.bindings)) throw new Error("invalid_payload");
  // "March 2027" is worth listing; a rough date that has gone by isn't.
  const thisMonth = new Date(w.from + 32 * DAY).toISOString().slice(0, 7);
  return wikidataReleases(type, data.results.bindings).filter((r) =>
    !r.vagueFrom || (/^\d{4}$/.test(r.vague ?? "") ? r.vague! >= thisMonth.slice(0, 4) : r.vagueFrom.slice(0, 7) >= thisMonth));
}

/* ---------- everything ---------- */

/** Never throws: titles whose source failed come back in `failed`. */
export async function fetchReleases(type: MediaType, ids: string[], fetcher: Fetcher = fetch, now = Date.now()): Promise<ReleaseResult> {
  const w = releaseWindow(now);
  const jobs: { ids: string[]; run: () => Promise<Release[]> }[] = [];
  const imdb = ids.filter((id) => id.startsWith("tt"));
  const rest = ids.filter((id) => !id.startsWith("tt"));
  if (imdb.length && (type === "movie" || type === "game")) jobs.push({ ids: imdb, run: () => imdbReleases(type, imdb, w, fetcher) });
  if (type === "series") {
    for (const id of rest) jobs.push({ ids: [id], run: async () => tvmazeReleases(id, await json(fetcher, `https://api.tvmaze.com/shows/${id}?embed[]=episodes&embed[]=seasons`)) });
  } else if (type === "game") {
    for (const id of rest) jobs.push({ ids: [id], run: () => steamReleases(id, fetcher) });
  } else if (type === "anime") {
    const mal = rest.filter((id) => !id.startsWith("kitsu:"));
    if (mal.length) jobs.push({ ids: mal, run: () => anilistReleases(mal, w, fetcher) });
    for (const id of rest.filter((x) => x.startsWith("kitsu:"))) jobs.push({ ids: [id], run: () => kitsuReleases(id, fetcher) });
  }
  const settled = await Promise.allSettled(jobs.map((job) => job.run()));
  const out: ReleaseResult = { releases: [], failed: [] };
  settled.forEach((result, i) => {
    if (result.status === "fulfilled") out.releases.push(...result.value.filter((r) => inWindow(r, w)));
    else {
      out.failed.push(...jobs[i].ids);
      // No ids, URLs or raw messages: just which source and why.
      const reason = result.reason instanceof Error ? (/^http_\d+$|^invalid_payload$/.test(result.reason.message) ? result.reason.message : result.reason.name) : "unknown";
      console.warn(JSON.stringify({ event: "release_source_unavailable", type, reason }));
    }
  });
  return out;
}
