/** Isolated browser-review fixtures. Never connects to a real Supabase project.
 * Run: node tests/support/review-server.mjs
 * Then: NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:3101 NEXT_PUBLIC_SUPABASE_ANON_KEY=review-only npm run dev -- --port 3100
 * Browse http://127.0.0.1:3102; sign in with reviewer@example.test / review-only.
 * REVIEW_SAMPLE=1 swaps the small test library for a full invented one, with
 * posters and friends (see .claude/skills/previewing-full-pages).
 */
import http from "node:http";
import net from "node:net";
const user = {
  id: "11111111-1111-4111-8111-111111111111",
  email: "reviewer@example.test",
  aud: "authenticated",
  role: "authenticated",
  app_metadata: {},
  user_metadata: {},
  created_at: new Date().toISOString(),
};
const profile = {
  ...user,
  username: "reviewer",
  display_name: "Review",
  avatar_url: null,
  banner_url: null,
  bio: null,
  home_layout: null,
};
const base = {
  user_id: user.id,
  cover_url: null,
  release_year: 2024,
  genres: ["Adventure"],
  meta: { _refreshedAt: new Date().toISOString() },
  status: "in_progress",
  rating: null,
  review: null,
  is_private: false,
  is_favorite: false,
  started_at: "2026-08-01",
  progress: null,
  hours_played: null,
  notes: null,
  pinned_at: null,
  live_service: false,
  current_thoughts: null,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
  completed_at: null,
};
let items = [
  {
    ...base,
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    external_id: "1",
    media_type: "series",
    title: "Review Series",
    progress: 3,
    meta: { ...base.meta, episodes: 8 },
  },
  {
    ...base,
    id: "anime-1",
    external_id: "21",
    media_type: "anime",
    title: "One Piece",
    progress: 500,
  },
  {
    ...base,
    id: "anime-2",
    external_id: "52991",
    media_type: "anime",
    title: "Frieren",
    progress: 12,
    meta: { ...base.meta, episodes: 28 },
  },
  {
    ...base,
    id: "game-1",
    external_id: "1",
    media_type: "game",
    title: "Beast of Reincarnation",
    hours_played: 8,
  },
  {
    ...base,
    id: "game-2",
    external_id: "2",
    media_type: "game",
    title: "Valorant",
    live_service: true,
    hours_played: 120,
  },
  {
    ...base,
    id: "game-3",
    external_id: "3",
    media_type: "game",
    title: "THE FINALS PLAYTEST",
    live_service: true,
  },
  {
    ...base,
    id: "game-4",
    external_id: "4",
    media_type: "game",
    title: "Firewatch",
    status: "completed",
    rating: 5,
    review:
      "A short game with a beautiful setting and a story that stayed with me. The quiet conversations and changing light made this a memorable evening.",
  },
  {
    ...base,
    id: "game-5",
    external_id: "5",
    media_type: "game",
    title: "3DMark",
    status: "backlog",
  },
  {
    ...base,
    id: "game-6",
    external_id: "tt0000006",
    media_type: "game",
    title: "Hollow Knight",
    status: "backlog",
  },
  {
    ...base,
    id: "movie-1",
    external_id: "6",
    media_type: "movie",
    title: "Review Film",
    status: "backlog",
  },
  // Not out yet, for the release calendar.
  {
    ...base,
    id: "movie-2",
    external_id: "tt0000007",
    media_type: "movie",
    title: "Future Film",
    status: "backlog",
    release_year: 2099,
  },
  {
    ...base,
    id: "game-7",
    external_id: "7",
    media_type: "game",
    title: "Future Game",
    status: "backlog",
    release_year: 2099,
  },
];
let failNext = false;
let watchSessions = [];
let diaryEntries = [];
let episodeRatings = [];
let goals = [];
/** Private notes: their own table, like the real one. The items rows never hold any. */
let itemNotes = [];
/** What the database does when an older copy of the app sends notes on an item. */
function moveNotes(item) {
  const text = item.notes;
  item.notes = null;
  if (!text?.trim()) return;
  const saved = itemNotes.find((n) => n.item_id === item.id);
  if (!saved) itemNotes.push({ item_id: item.id, user_id: item.user_id, notes: text, updated_at: new Date().toISOString() });
  else if (text.includes(saved.notes)) saved.notes = text;
  else if (!saved.notes.includes(text)) saved.notes += `\n\n${text}`;
}
let steamLinks = [];
let steamPlaytime = [];
let steamPrivate = false;
/** Tables only the sample library fills; without it they answer with nothing. */
let tables = {};
const sample = process.env.REVIEW_SAMPLE
  ? await import("../../.claude/skills/previewing-full-pages/scripts/sample.mjs")
  : null;
if (sample) ({ items, itemNotes, goals, diaryEntries, watchSessions, tables } = sample.sampleState(base, profile));
// A stand-in Steam library: one game in the review library and played
// long ago, one waiting in the backlog, and two not in the library.
const daysAgo = (n) => Math.floor(Date.now() / 1000) - n * 86400;
const steamGames = [
  { appid: 1, name: "Beast of Reincarnation", playtime_forever: 480, rtime_last_played: daysAgo(30) },
  { appid: 5, name: "3DMark", playtime_forever: 0, rtime_last_played: 0 },
  { appid: 1145360, name: "Hades", playtime_forever: 600, rtime_last_played: daysAgo(2) },
  { appid: 620, name: "Portal 2", playtime_forever: 900, rtime_last_played: daysAgo(200) },
  // In the library under an IMDb id: matched by title, with recent play.
  { appid: 367520, name: "Hollow Knight™", playtime_forever: 1200, playtime_2weeks: 60, rtime_last_played: daysAgo(3) },
];
const writes = [];
/** What the password screens asked for. Kept apart from `writes`, which other specs count. */
const authCalls = [];
function json(res, data, code = 200) {
  res.writeHead(code, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "*",
    "Access-Control-Allow-Methods": "GET,POST,PUT,PATCH,DELETE,HEAD,OPTIONS",
    "Access-Control-Expose-Headers": "Content-Range",
    "Content-Range": "0-0/1",
  });
  res.end(JSON.stringify(data));
}
async function body(req) {
  let text = "";
  for await (const chunk of req) text += chunk;
  return text ? JSON.parse(text) : {};
}
function matches(row, params) {
  for (const [key, filter] of params) {
    if (["select", "order", "limit", "or", "offset"].includes(key)) continue;
    if (filter.startsWith("eq.") && String(row[key]) !== filter.slice(3))
      return false;
    if (filter.startsWith("neq.") && String(row[key]) === filter.slice(4))
      return false;
    if (filter === "is.null" && row[key] != null) return false;
    if (filter.startsWith("gte.") && !(String(row[key]) >= filter.slice(4))) return false;
    if (filter.startsWith("lte.") && !(String(row[key]) <= filter.slice(4))) return false;
    if (filter.startsWith("lt.") && !(row[key] != null && String(row[key]) < filter.slice(3))) return false;
    if (
      filter.startsWith("in.(") &&
      !filter.slice(4, -1).split(",").includes(String(row[key]))
    )
      return false;
  }
  return true;
}
/** The two shapes the app sends as `or`: "(a.eq.1,b.eq.1)" and "(and(a.eq.1,b.eq.2),and(…))". */
function matchesEither(row, or) {
  if (!or) return true;
  const all = (list) => list.split(",").every((part) => {
    const [, key, value] = /^(\w+)\.eq\.(.*)$/.exec(part) ?? [];
    return !key || String(row[key]) === value;
  });
  const pairs = [...or.matchAll(/and\(([^)]*)\)/g)].map((m) => m[1]);
  return (pairs.length ? pairs : or.slice(1, -1).split(",")).some(all);
}
http
  .createServer(async (req, res) => {
    const url = new URL(req.url, "http://127.0.0.1");
    if (req.method === "OPTIONS") return json(res, {});
    if (url.pathname === "/__review/fail-next" && req.method === "POST") {
      failNext = true;
      return json(res, { ready: true });
    }
    if (url.pathname === "/__review/state") return json(res, { items, itemNotes, writes, diaryEntries, episodeRatings, goals, steamLinks, steamPlaytime, authCalls });
    // Steam Web API stand-in (the app's server calls it with STEAM_API_BASE).
    if (url.pathname === "/steam-api/ISteamUser/ResolveVanityURL/v0001/") {
      return json(res, { response: url.searchParams.get("vanityurl") === "reviewer" ? { steamid: "76561197960287930", success: 1 } : { success: 42 } });
    }
    if (url.pathname === "/steam-api/IPlayerService/GetOwnedGames/v0001/") {
      return json(res, { response: steamPrivate ? {} : { game_count: steamGames.length, games: steamGames } });
    }
    if (url.pathname === "/steam-api/ISteamUser/GetPlayerSummaries/v0002/") {
      return json(res, { response: { players: [{ steamid: url.searchParams.get("steamids"), personaname: "Review Player" }] } });
    }
    if (url.pathname === "/anilist" && req.method === "POST") {
      const { variables } = await body(req);
      if (variables?.name !== "reviewer")
        return json(res, { data: { MediaListCollection: null }, errors: [{ message: "User not found", status: 404 }] }, 404);
      const media = (id, idMal, english, romaji, episodes, seasonYear) => ({ id, idMal, title: { english, romaji }, coverImage: { large: null }, episodes, seasonYear });
      const none = { year: null, month: null, day: null };
      return json(res, { data: { MediaListCollection: { lists: [
        { entries: [
          { status: "CURRENT", progress: 5, score: 0, startedAt: { year: 2026, month: 11, day: 2 }, completedAt: none, media: media(171018, 57334, "Dan Da Dan", "Dandadan", 12, 2024) },
          { status: "CURRENT", progress: 500, score: 0, startedAt: none, completedAt: none, media: media(21, 21, "One Piece", "ONE PIECE", null, 1999) },
        ] },
        { entries: [
          { status: "COMPLETED", progress: 12, score: 9, startedAt: { year: 2024, month: 12, day: 1 }, completedAt: { year: 2024, month: 12, day: 31 }, media: media(130003, 47917, "Bocchi the Rock!", "Bocchi the Rock!", 12, 2022) },
        ] },
        { entries: [
          { status: "PLANNING", progress: 0, score: 0, startedAt: none, completedAt: none, media: media(999001, null, null, "AniList Only Short", 1, 2025) },
        ] },
      ] } } });
    }
    if (url.pathname === "/__review/steam-play" && req.method === "POST") {
      const { appid, minutes } = await body(req);
      const game = steamGames.find((g) => String(g.appid) === String(appid));
      game.playtime_forever += minutes;
      // Steam counts in whole seconds: round up, and never repeat one, so a quick run keeps its order.
      const newest = Math.max(...steamGames.map((g) => g.rtime_last_played ?? 0));
      game.rtime_last_played = Math.max(Math.ceil(Date.now() / 1000), newest + 1);
      return json(res, game);
    }
    if (url.pathname === "/__review/steam-idle" && req.method === "POST") {
      // Last played on Steam, and last touched in Backlog, `days` ago.
      const { appid, itemId, days } = await body(req);
      steamGames.find((g) => String(g.appid) === String(appid)).rtime_last_played = daysAgo(days);
      items.find((i) => i.id === itemId).updated_at = new Date(Date.now() - days * 86400_000).toISOString();
      return json(res, { ok: true });
    }
    if (url.pathname === "/__review/steam-private" && req.method === "POST") {
      steamPrivate = Boolean((await body(req)).private);
      return json(res, { steamPrivate });
    }
    if (url.pathname === "/__review/steam-rewind" && req.method === "POST") {
      // As if the last sync was four hours ago, so the app syncs again.
      for (const link of steamLinks) link.last_synced_at = new Date(Date.now() - 4 * 3600_000).toISOString();
      return json(res, { ok: true });
    }
    if (url.pathname === "/rest/v1/steam_links" || url.pathname === "/rest/v1/steam_playtime") {
      const isLinks = url.pathname.endsWith("steam_links");
      const table = isLinks ? steamLinks : steamPlaytime;
      const key = (r) => isLinks ? r.user_id : `${r.user_id}:${r.appid}`;
      const matched = table.filter((row) => matches(row, url.searchParams));
      if (req.method === "POST") {
        const input = await body(req);
        for (const row of Array.isArray(input) ? input : [input]) {
          const next = { ...(isLinks ? { pause_after_days: 30 } : { dismissed: false }), ...row, user_id: user.id };
          const at = table.findIndex((r) => key(r) === key(next));
          if (at >= 0) table[at] = { ...table[at], ...next };
          else table.push(next);
        }
        writes.push({ method: "UPSERT", table: isLinks ? "steam_links" : "steam_playtime" });
        return json(res, null, 201);
      }
      if (req.method === "PATCH") {
        const patch = await body(req);
        for (const row of matched) Object.assign(row, patch);
        return json(res, null, 204);
      }
      if (req.method === "DELETE") {
        if (isLinks) steamLinks = steamLinks.filter((r) => !matched.includes(r));
        else steamPlaytime = steamPlaytime.filter((r) => !matched.includes(r));
        return json(res, null, 204);
      }
      let rows = matched;
      if (url.searchParams.get("order")?.startsWith("last_played.desc")) rows = [...rows].sort((a, b) => String(b.last_played).localeCompare(String(a.last_played)));
      return json(res, rows);
    }
    if (url.pathname === "/__review/seed-year" && req.method === "POST") {
      // A year with enough in it for Year in Backlog: finishes across months
      // and types, a few game sessions and some episode nights.
      // Last year, so specs that log things today can't change its numbers.
      const year = new Date().getUTCFullYear() - 1;
      const day = (m, d) => `${year}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      const finish = (id, m, d, extra) => Object.assign(items.find((i) => i.id === id), { status: "completed", completed_at: `${day(m, d)}T20:00:00+00:00`, ...extra });
      finish("game-4", 1, 14, { genres: ["Adventure", "Mystery"] });
      finish("game-1", 3, 2, { rating: 4, genres: ["Adventure"] });
      const extra = [
        ["year-film-1", "movie", "Night Train", 3, 9, 5, ["Drama"]],
        ["year-film-2", "movie", "Paper Moons", 3, 21, 3.5, ["Drama", "Comedy"]],
        ["year-anime-1", "anime", "Signal Bloom", 6, 30, 4.5, ["Mystery"]],
      ];
      for (const [id, media_type, title, m, d, rating, genres] of extra) {
        if (!items.some((i) => i.id === id)) items.push({ ...base, id, external_id: id, media_type, title, status: "completed", rating, genres, cover_url: null, completed_at: `${day(m, d)}T20:00:00+00:00` });
      }
      for (const [i, [m, d, minutes]] of [[1, 10, 90], [1, 14, 120], [3, 2, 60]].entries()) {
        diaryEntries.push({ id: `seed-entry-${i}`, item_id: "game-1", user_id: user.id, logged_on: day(m, d), minutes, rating: null, note: null, is_rewatch: false, finished: false, created_at: `${day(m, d)}T21:00:00Z` });
      }
      for (const [i, [m, d, n]] of [[1, 14, 3], [2, 2, 2]].entries()) {
        watchSessions.push({ id: `seed-session-${i}`, item_id: "anime-1", user_id: user.id, watched_on: day(m, d), episodes: Array.from({ length: n }, (_, e) => ({ season: 1, episode: e + 1 })), is_rewatch: false, created_at: `${day(m, d)}T22:00:00Z` });
      }
      if (!goals.some((g) => g.year === year)) goals.push({ user_id: user.id, year, scope: "all", target: 12, updated_at: `${year}-01-01T00:00:00Z` });
      return json(res, { year });
    }
    if (url.pathname === "/rest/v1/goals") {
      if (req.method === "POST") {
        const input = await body(req);
        if (failNext) { failNext = false; return json(res, { message: "Simulated save failure", code: "REVIEW" }, 503); }
        for (const row of Array.isArray(input) ? input : [input]) {
          const same = (g) => g.year === row.year && g.scope === row.scope;
          goals = [...goals.filter((g) => !same(g)), { ...row, user_id: user.id }];
        }
        writes.push({ method: "UPSERT", table: "goals", input });
        return json(res, null, 201);
      }
      const matched = goals.filter((row) => matches(row, url.searchParams));
      if (req.method === "DELETE") {
        goals = goals.filter((row) => !matched.includes(row));
        writes.push({ method: "DELETE", table: "goals", scopes: matched.map((g) => g.scope) });
        return json(res, null, 204);
      }
      return json(res, matched);
    }
    if (url.pathname === "/rest/v1/item_notes") {
      const matched = itemNotes.filter((row) => matches(row, url.searchParams));
      if (req.method === "POST") {
        const input = await body(req);
        if (failNext) { failNext = false; return json(res, { message: "Simulated save failure", code: "REVIEW" }, 503); }
        const skip = String(req.headers.prefer).includes("ignore-duplicates");
        for (const row of Array.isArray(input) ? input : [input]) {
          if (!row.notes?.trim() || !items.some((i) => i.id === row.item_id && i.user_id === user.id)) return json(res, { message: "Refused", code: "42501" }, 403);
          const saved = itemNotes.find((n) => n.item_id === row.item_id);
          if (!saved) itemNotes.push({ ...row, user_id: user.id });
          else if (!skip) Object.assign(saved, row);
        }
        writes.push({ method: "UPSERT", table: "item_notes", input });
        return json(res, null, 201);
      }
      if (req.method === "DELETE") {
        if (failNext) { failNext = false; return json(res, { message: "Simulated save failure", code: "REVIEW" }, 503); }
        itemNotes = itemNotes.filter((row) => !matched.includes(row));
        writes.push({ method: "DELETE", table: "item_notes", ids: matched.map((row) => row.item_id) });
        return json(res, null, 204);
      }
      return json(res, req.headers.accept?.includes("object") ? (matched[0] ?? null) : matched);
    }
    if (url.pathname === "/rest/v1/episode_watch_sessions") {
      const rows = watchSessions.filter((row) => matches(row, url.searchParams)).sort((a, b) => b.created_at.localeCompare(a.created_at));
      return json(res, rows.slice(0, Number(url.searchParams.get("limit") ?? 20)));
    }
    if (url.pathname === "/rest/v1/diary_entries") {
      const matched = diaryEntries.filter((row) => matches(row, url.searchParams));
      if (req.method === "DELETE") {
        diaryEntries = diaryEntries.filter((row) => !matched.includes(row));
        writes.push({ method: "DELETE", table: "diary_entries", ids: matched.map((row) => row.id) });
        return json(res, null, 204);
      }
      return json(res, matched.sort((a, b) => b.logged_on.localeCompare(a.logged_on)));
    }
    if (url.pathname === "/rest/v1/episode_ratings") {
      if (req.method === "POST") {
        const input = await body(req);
        if (failNext) { failNext = false; return json(res, { message: "Simulated save failure", code: "REVIEW" }, 503); }
        for (const row of Array.isArray(input) ? input : [input]) {
          const same = (r) => r.item_id === row.item_id && r.kind === row.kind && r.key === row.key;
          episodeRatings = [...episodeRatings.filter((r) => !same(r)), { ...row, user_id: user.id }];
        }
        writes.push({ method: "UPSERT", table: "episode_ratings", input });
        return json(res, null, 201);
      }
      const matched = episodeRatings.filter((row) => matches(row, url.searchParams));
      if (req.method === "DELETE") {
        episodeRatings = episodeRatings.filter((row) => !matched.includes(row));
        writes.push({ method: "DELETE", table: "episode_ratings" });
        return json(res, null, 204);
      }
      return json(res, matched);
    }
    // Stand-in for restore_backup: works on copies and keeps them only if every step passes.
    if (url.pathname === "/rest/v1/rpc/restore_backup") {
      const { p_plan: plan } = await body(req);
      if (failNext) { failNext = false; return json(res, { message: "Simulated save failure", code: "XX000" }, 500); }
      if (plan.user_id !== user.id) return json(res, { message: "You're signed in to a different account now.", code: "P0001" }, 400);
      const own = (rows) => rows.map((row) => ({ ...row, user_id: user.id }));
      const next = items.map((i) => ({ ...i }));
      const mine = (id) => next.find((i) => i.id === id && i.user_id === user.id);
      const children = [...plan.sessions, ...plan.diary_entries, ...plan.episode_ratings, ...plan.top_picks, ...plan.notes];
      const added = new Set(plan.insert.map((i) => i.id));
      const needed = [...plan.park, ...plan.update].map((p) => p.id)
        .concat(plan.remove, children.map((c) => c.item_id).filter((id) => !added.has(id)));
      if (!needed.every(mine)) return json(res, { message: "A title changed on another device while restoring.", code: "P0001" }, 400);
      for (const { id, patch } of [...plan.park, ...plan.update]) {
        const { id: _id, user_id: _user, created_at: _created, notes: _notes, ...columns } = patch;
        Object.assign(mine(id), columns);
      }
      next.push(...own(plan.insert).map((i) => ({ ...base, ...i, notes: null })));
      const stays = (row, key = "item_id") => !plan.remove.includes(row[key]);
      const kept = next.filter((i) => stays(i, "id"));
      const keys = kept.map((i) => `${i.user_id}|${i.media_type}|${i.external_id}`);
      if (new Set(keys).size !== keys.length) return json(res, { message: "duplicate key value violates unique constraint", code: "23505" }, 409);
      items = kept;
      watchSessions = [...watchSessions, ...own(plan.sessions)].filter((r) => stays(r));
      diaryEntries = [...diaryEntries, ...own(plan.diary_entries)].filter((r) => stays(r));
      episodeRatings = [...episodeRatings, ...own(plan.episode_ratings)].filter((r) => stays(r));
      tables.top_picks = [...(tables.top_picks ?? []).filter((p) => !plan.clear_top_picks.includes(p.id)), ...own(plan.top_picks)].filter((r) => stays(r));
      const noted = new Set(plan.notes.map((n) => n.item_id));
      itemNotes = [...itemNotes.filter((n) => !noted.has(n.item_id)), ...own(plan.notes)].filter((r) => stays(r));
      writes.push({ method: "RPC", table: "restore_backup", input: plan });
      return json(res, { updated: plan.update.length, added: plan.insert.length, sessions: plan.sessions.length, removed: plan.remove.length });
    }
    if (url.pathname === "/rest/v1/rpc/log_diary_entry") {
      const input = await body(req);
      if (failNext) { failNext = false; return json(res, { message: "Simulated save failure", code: "REVIEW" }, 503); }
      const item = items.find((row) => row.id === input.p_item_id);
      if (!item) return json(res, { message: "Title unavailable." }, 400);
      if (diaryEntries.some((row) => row.id === input.p_request_id)) return json(res, item);
      const rewatch = Boolean(input.p_rewatch), finished = Boolean(input.p_finished);
      diaryEntries.push({ id: input.p_request_id, item_id: item.id, user_id: user.id, logged_on: input.p_logged_on,
        minutes: input.p_minutes ?? null, rating: input.p_rating ?? null, note: input.p_note?.trim() || null,
        is_rewatch: rewatch, finished, created_at: new Date().toISOString() });
      if (input.p_minutes && item.media_type === "game") item.hours_played = Math.round(((item.hours_played ?? 0) + input.p_minutes / 60) * 10) / 10;
      if (finished && !rewatch) {
        if (item.status !== "completed") item.completed_at = `${input.p_logged_on}T12:00:00+00:00`;
        item.status = "completed";
      } else if (item.status === "backlog" && !rewatch) item.status = "in_progress";
      if (!rewatch) item.started_at ??= input.p_logged_on;
      if (input.p_rating != null) item.rating = input.p_rating;
      item.updated_at = new Date().toISOString();
      writes.push({ method: "RPC", input });
      return json(res, item);
    }
    if (url.pathname === "/rest/v1/rpc/log_episode_watch" || url.pathname === "/rest/v1/rpc/undo_episode_watch") {
      const input = await body(req);
      if (failNext) { failNext = false; return json(res, { message: "Simulated save failure", code: "REVIEW" }, 503); }
      const item = items.find((row) => row.id === input.p_item_id);
      if (!item) return json(res, { message: "Title unavailable." }, 400);
      if (url.pathname.endsWith("/log_episode_watch")) {
        const existing = watchSessions.find((row) => row.id === input.p_request_id);
        if (existing) return json(res, item);
        if ((item.progress ?? 0) !== input.p_expected_progress) return json(res, { message: "Progress changed on another screen. Reopen the title before logging." }, 400);
        const after = (item.progress ?? 0) + (input.p_rewatch ? 0 : input.p_episodes.length);
        watchSessions.push({ id: input.p_request_id, item_id: item.id, user_id: user.id, watched_on: input.p_watched_on,
          episodes: input.p_episodes, is_rewatch: input.p_rewatch, progress_before: item.progress ?? 0, progress_after: after,
          status_before: item.status, started_at_before: item.started_at, created_at: new Date().toISOString() });
        item.progress = after;
        if (!input.p_rewatch) { if (["backlog", "on_hold", "dropped"].includes(item.status)) item.status = "in_progress"; item.started_at ??= input.p_watched_on; }
      } else {
        const log = watchSessions.find((row) => row.id === input.p_session_id && row.item_id === item.id);
        if (!log || log.progress_after !== item.progress) return json(res, { message: "Progress changed since this log." }, 400);
        item.progress = log.progress_before;
        watchSessions = watchSessions.filter((row) => row.id !== log.id);
      }
      item.updated_at = new Date().toISOString();
      writes.push({ method: "RPC", input });
      return json(res, item);
    }
    // Any password signs in, except this one, which stands for a mistyped one.
    if (url.pathname.startsWith("/auth/v1/token")) {
      if ((await body(req)).password === "wrong-password") return json(res, { error_code: "invalid_credentials", msg: "Invalid login credentials" }, 400);
      const encode = (v) =>
        Buffer.from(JSON.stringify(v)).toString("base64url");
      const token = `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ sub: user.id, exp: Math.floor(Date.now() / 1000) + 3600 })}.review`;
      return json(res, {
        access_token: token,
        refresh_token: "review-only",
        expires_in: 3600,
        token_type: "bearer",
        user,
      });
    }
    if (url.pathname === "/auth/v1/recover" && req.method === "POST") {
      const { email } = await body(req);
      authCalls.push({ call: "recover", email, redirectTo: url.searchParams.get("redirect_to") });
      if (email === "limited@example.test") return json(res, { error_code: "over_email_send_rate_limit", msg: "RAW rate limit text" }, 429);
      if (email === "refused@example.test") return json(res, { error_code: "unexpected_failure", msg: "RAW provider text" }, 500);
      return json(res, {});
    }
    if (url.pathname === "/auth/v1/user" && req.method === "PUT") {
      const { password } = await body(req);
      if (password === "review-only") return json(res, { error_code: "same_password", msg: "RAW same text" }, 422);
      if (password === "password") return json(res, { error_code: "weak_password", msg: "RAW weak text", weak_password: { reasons: ["pwned"] } }, 422);
      authCalls.push({ call: "password", password });
      return json(res, user);
    }
    if (url.pathname === "/auth/v1/logout") {
      authCalls.push({ call: "logout", scope: url.searchParams.get("scope") });
      return json(res, {});
    }
    if (url.pathname === "/auth/v1/user") return json(res, user);
    const table = tables[url.pathname.replace("/rest/v1/", "")];
    if (table) {
      const rows = table.filter((row) => matches(row, url.searchParams) && matchesEither(row, url.searchParams.get("or")));
      if (req.method === "PATCH") {
        const patch = await body(req);
        for (const row of rows) Object.assign(row, patch);
      }
      return json(res, req.headers.accept?.includes("object") ? (rows[0] ?? null) : rows);
    }
    if (url.pathname === "/rest/v1/profiles")
      return json(
        res,
        req.headers.accept?.includes("object") ? profile : [profile],
      );
    if (url.pathname === "/rest/v1/items") {
      const matched = items.filter((i) => matches(i, url.searchParams));
      if (req.method === "HEAD") return json(res, null);
      if (req.method === "PATCH") {
        const patch = await body(req);
        if (failNext) {
          failNext = false;
          return json(
            res,
            { message: "Simulated save failure", code: "REVIEW" },
            503,
          );
        }
        writes.push({ method: "PATCH", ids: matched.map((i) => i.id), patch });
        for (const item of matched) { Object.assign(item, patch); moveNotes(item); }
        return json(
          res,
          req.headers.accept?.includes("object") ? matched[0] : matched,
        );
      }
      if (req.method === "POST") {
        const rows = await body(req);
        const added = (Array.isArray(rows) ? rows : [rows]).map((row) => ({ ...base, id: row.id ?? `added-${items.length}`, ...row }));
        items.push(...added);
        added.forEach(moveNotes);
        writes.push({ method: "POST", rows });
        return json(res, rows, 201);
      }
      if (req.method === "DELETE") {
        items = items.filter((i) => !matched.includes(i));
        itemNotes = itemNotes.filter((n) => items.some((i) => i.id === n.item_id));
        return json(res, []);
      }
      let data = matched;
      const newest = url.searchParams.get("order")?.match(/^(created_at|updated_at)\.desc/)?.[1];
      if (newest) data = [...data].sort((a, b) => Date.parse(b[newest]) - Date.parse(a[newest]));
      if (url.searchParams.has("or"))
        data = data.filter((i) => i.review || i.current_thoughts);
      if (url.searchParams.has("limit"))
        data = data.slice(0, Number(url.searchParams.get("limit")));
      return json(
        res,
        req.headers.accept?.includes("object") ? (data[0] ?? null) : data,
      );
    }
    return json(res, []);
  })
  .listen(3101, "127.0.0.1", () =>
    console.log("Review data: http://127.0.0.1:3101"),
  );
// Offline search answers for the CSV importer spec; anything else goes upstream.
const searchFixtures = {
  "series:Severance": { externalId: "95396", title: "Severance", year: 2022 },
  "series:Nowhere Show": { externalId: "nope", title: "Something Else", year: 1990 },
  "movie:Dune": { externalId: "438631", title: "Dune", year: 2021 },
  "series:Dune": { externalId: "90228", title: "Dune: Prophecy", year: 2024 },
  "movie:Severance": { externalId: "29426", title: "Severance", year: 2006 },
};
const proxy = http
  .createServer((req, res) => {
    if (sample) {
      const url = new URL(req.url, "http://proxy");
      const art = sample.posterFor(url.pathname.match(/^\/sample-posters\/([a-z0-9-]+)\.svg$/)?.[1]);
      if (art) { res.writeHead(200, { "Content-Type": "image/svg+xml" }); return res.end(art); }
      const answer = sample.sampleApi(url.pathname, url.searchParams);
      if (answer) return json(res, answer);
    }
    if (req.url.startsWith("/api/episodes/catalogue")) return json(res, {
      episodes: Array.from({ length: 8 }, (_, i) => ({ ordinal: i + 1, season: i < 4 ? 1 : 2, number: i % 4 + 1, title: `Chapter ${i + 1}` })),
    });
    if (req.url.startsWith("/api/episodes")) return json(res, { availability: { aired: 8, latestAirAt: "2026-10-01T12:00:00Z", nextAirAt: null }, source: "tvmaze" });
    if (req.url.startsWith("/api/import/steam"))
      return json(res, {
        results: [
          {
            appid: "new-1",
            name: "New Adventure",
            hoursPlayed: 10,
            coverUrl: null,
          },
          { appid: "new-2", name: "3DMark", hoursPlayed: 2, coverUrl: null },
          {
            appid: "new-3",
            name: "New Adventure Playtest",
            hoursPlayed: 3,
            coverUrl: null,
          },
          { appid: "new-4", name: "Firewatch", hoursPlayed: 4, coverUrl: null },
        ],
      });
    if (req.url.startsWith("/api/refresh"))
      return json(res, {
        result: { year: 2024, genres: ["Adventure"], meta: {} },
      });
    if (req.url.startsWith("/api/trending")) return json(res, { results: [] });
    if (req.url.startsWith("/api/search?")) {
      const q = new URL(req.url, "http://proxy").searchParams;
      const hit = searchFixtures[`${q.get("type")}:${q.get("q")}`];
      if (hit) return json(res, { results: [{ coverUrl: null, genres: ["Drama"], meta: {}, ...hit }] });
    }
    const upstream = http.request(
      {
        hostname: "127.0.0.1",
        port: 3100,
        path: req.url,
        method: req.method,
        headers: req.headers,
      },
      (reply) => {
        res.writeHead(reply.statusCode, reply.headers);
        reply.pipe(res);
      },
    );
    upstream.on("error", () => {
      res.writeHead(502);
      res.end("Start the Next.js server on port 3100.");
    });
    req.pipe(upstream);
  })
  .listen(3102, "127.0.0.1", () =>
    console.log("Review app: http://127.0.0.1:3102"),
  );

proxy.on("upgrade", (req, socket, head) => {
  const upstream = net.connect(3100, "127.0.0.1", () => {
    upstream.write(
      `${req.method} ${req.url} HTTP/1.1\r\n` +
        Object.entries(req.headers)
          .map(([k, v]) => `${k}: ${v}`)
          .join("\r\n") +
        "\r\n\r\n",
    );
    if (head.length) upstream.write(head);
    socket.pipe(upstream).pipe(socket);
  });
  upstream.on("error", () => socket.destroy());
  socket.on("error", () => upstream.destroy());
});
