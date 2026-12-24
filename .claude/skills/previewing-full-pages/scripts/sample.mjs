// An invented library, friends and year for tests/support/review-server.mjs
// (REVIEW_SAMPLE=1). No real titles, people or ratings.
import { poster } from "./posters.mjs";

const now = Date.now();
const DAY = 86_400_000;
const iso = (daysAgo) => new Date(now - daysAgo * DAY).toISOString();
const day = (daysAgo) => iso(daysAgo).slice(0, 10);
const year = new Date(now).getUTCFullYear();
const finished = (m, d) => `${year}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}T20:00:00+00:00`;

// slug, type, title, [style, colours], genres, release year, the rest
const LIBRARY = [
  ["saltmarsh", "game", "Saltmarsh", ["sun", ["#12343b", "#e08e45", "#f4e3c1"]], ["Adventure", "Mystery"], 2025, { status: "in_progress", hours_played: 14.5, started_at: day(20), current_thoughts: "The tide mechanic finally clicked." }],
  ["emberline", "game", "Emberline", ["stripes", ["#2a0f1c", "#d1495b", "#edae49"]], ["Action", "Racing"], 2026, { status: "in_progress", live_service: true, hours_played: 120 }],
  ["paper-kingdom", "game", "Paper Kingdom", ["grid", ["#f2e8cf", "#386641", "#bc4749"]], ["Strategy"], 2023, { status: "completed", rating: 4.5, hours_played: 38, completed_at: finished(3, 9), review: "Folds up neatly, then keeps surprising you. The last act earns every quiet hour before it." }],
  ["low-orbit", "game", "Low Orbit", ["rings", ["#0b132b", "#3a506b", "#5bc0be"]], ["Simulation"], 2024, { status: "completed", rating: 3.5, hours_played: 22, completed_at: finished(7, 18) }],
  ["the-ninth-lantern", "game", "The Ninth Lantern", ["door", ["#1b1b2f", "#e2b714", "#f5f0e1"]], ["Adventure", "Puzzle"], 2025, { status: "completed", rating: 5, is_favorite: true, hours_played: 17, completed_at: finished(10, 4), review: "I finished it at two in the morning and went straight back to the first room." }],
  ["glasshouse", "game", "Glasshouse", ["blobs", ["#134e4a", "#2dd4bf", "#a3e635"]], ["Puzzle"], 2022, { status: "backlog", pinned_at: iso(3) }],
  ["iron-meridian", "game", "Iron Meridian", ["peaks", ["#33272a", "#8d6b5d", "#ffc6a5"]], ["Strategy", "Role-playing"], 2021, { status: "on_hold", hours_played: 9 }],
  ["a-very-long-goodbye", "game", "A Very Long Goodbye to the Last Lighthouse Keeper of Northern Skerry", ["sun", ["#3d405b", "#f2cc8f", "#f4f1de"]], ["Adventure"], 2024, { status: "backlog" }],
  ["static-garden", "game", "Static Garden", ["grid", ["#111111", "#8338ec", "#ffbe0b"]], ["Horror"], 2020, { status: "dropped", hours_played: 2 }],
  ["no-art-yet", "game", "Untitled Harbour Game", null, ["Indie"], year + 1, { status: "backlog" }],
  ["moth-and-rust", "game", "Moth & Rust", ["rings", ["#582f0e", "#a68a64", "#ede0d4"]], ["Role-playing"], 2023, { status: "backlog" }],
  ["velocity-nine", "game", "Velocity Nine", ["stripes", ["#03045e", "#00b4d8", "#caf0f8"]], ["Racing"], 2025, { status: "backlog" }],

  ["night-ferry", "movie", "Night Ferry", ["sun", ["#14213d", "#fca311", "#e5e5e5"]], ["Drama"], 2024, { status: "completed", rating: 4.5, completed_at: finished(1, 14), review: "Two people and a boat. That's all it needs." }],
  ["the-understudy", "movie", "The Understudy", ["door", ["#7f1d1d", "#fecaca", "#fff1f2"]], ["Thriller"], 2025, { status: "completed", rating: 4, completed_at: finished(3, 21) }],
  ["salt-roads", "movie", "Salt Roads", ["peaks", ["#e9c46a", "#264653", "#fefae0"]], ["Documentary"], 2023, { status: "completed", rating: 3, completed_at: finished(5, 2) }],
  ["orbiters", "movie", "Orbiters", ["rings", ["#240046", "#7b2cbf", "#ffd6ff"]], ["Science fiction"], 2026, { status: "backlog" }],
  ["sunday-people", "movie", "Sunday People", ["blobs", ["#7c2d12", "#fb923c", "#fde047"]], ["Comedy"], 2022, { status: "completed", rating: 3.5, completed_at: finished(11, 15) }],

  ["the-weather-room", "series", "The Weather Room", ["blobs", ["#1e3a8a", "#60a5fa", "#c084fc"]], ["Drama", "Mystery"], 2025, { status: "in_progress", progress: 5, started_at: day(16), external_id: "9001", meta: { episodes: 8, network: "Channel North" } }],
  ["county-lines", "series", "Harbour County", ["peaks", ["#0f4c5c", "#5f0f40", "#fb8b24"]], ["Crime"], 2024, { status: "in_progress", progress: 10, external_id: "9002", meta: { episodes: 16, network: "Harbour TV" } }],
  ["second-kitchen", "series", "Second Kitchen", ["grid", ["#fff8f0", "#e76f51", "#2a9d8f"]], ["Comedy"], 2023, { status: "completed", rating: 4, completed_at: finished(6, 27), external_id: "9003", progress: 10, meta: { episodes: 10 } }],

  ["signal-bloom", "anime", "Signal Bloom", ["blobs", ["#831843", "#f472b6", "#fbbf24"]], ["Mystery", "Slice of life"], 2026, { status: "in_progress", progress: 9, external_id: "8001", meta: { episodes: 24, studios: ["Studio Lantern"], malScore: 8.4 } }],
  ["kite-season", "anime", "Kite Season", ["sun", ["#0077b6", "#ffffff", "#ffffff"]], ["Sport"], 2024, { status: "completed", rating: 4.5, completed_at: finished(8, 30), external_id: "8002", progress: 12, meta: { episodes: 12 } }],
  ["ghosts-of-line-six", "anime", "Ghosts of Line Six", ["stripes", ["#10002b", "#e0aaff", "#9d4edd"]], ["Supernatural"], 2025, { status: "completed", rating: 5, is_favorite: true, completed_at: finished(10, 26), external_id: "8003", progress: 13, meta: { episodes: 13 }, review: "The quietest finale I've seen, and the one I keep thinking about." }],
];

const FRIENDS = [
  ["22222222-2222-4222-8222-222222222222", "priya", "Priya Nair", "Puzzle games and slow films."],
  ["33333333-3333-4333-8333-333333333333", "marcus", "Marcus Webb", null],
  ["44444444-4444-4444-8444-444444444444", "elena", "Elena Duarte", "Anime, mostly."],
  ["55555555-5555-4555-8555-555555555555", "theo", "Theo Lindqvist", null],
];
const FRIEND_TITLES = [
  ["the-long-orchard", "game", "The Long Orchard", ["peaks", ["#dda15e", "#283618", "#fefae0"]], [[0, 5], [1, 4.5]]],
  ["tin-astronaut", "movie", "Tin Astronaut", ["rings", ["#22223b", "#c9ada7", "#f2e9e4"]], [[0, 4.5]]],
  ["marrow-street", "series", "Marrow Street", ["door", ["#2d6a4f", "#d8f3dc", "#ffffff"]], [[1, 4]]],
  ["blue-hour-club", "anime", "Blue Hour Club", ["blobs", ["#0c4a6e", "#38bdf8", "#818cf8"]], [[2, 5], [0, 4]]],
  ["the-ninth-lantern", "game", "The Ninth Lantern", null, [[0, 4.5], [1, 3]]],
  ["night-ferry", "movie", "Night Ferry", null, [[0, 4.5], [2, 2.5]]],
];

const art = new Map();
for (const [slug, , title, look] of [...LIBRARY, ...FRIEND_TITLES]) if (look) art.set(slug, poster(look[0], look[1], title));
/** Poster SVG for /sample-posters/<slug>.svg, or null. */
export const posterFor = (slug) => art.get(slug) ?? null;
const url = (slug) => (art.has(slug) ? `/sample-posters/${slug}.svg` : null);

export function sampleState(base, me) {
  const row = ([slug, media_type, title, , genres, release_year, rest], i) => ({
    ...base, id: `item-${slug}`, external_id: `sample-${slug}`, media_type, title, cover_url: url(slug), genres, release_year,
    created_at: iso(10 + i * 3), updated_at: iso(i / 4), started_at: null, status: "backlog", ...rest,
    meta: { ...base.meta, ...(rest.meta ?? {}) },
  });
  const items = LIBRARY.map(row);
  const friendItems = FRIEND_TITLES.flatMap(([slug, media_type, title, , ratings], i) => ratings.map(([f, rating]) => ({
    ...base, id: `friend-${f}-${slug}`, user_id: FRIENDS[f][0], external_id: `sample-${slug}`, media_type, title, cover_url: url(slug),
    status: "completed", rating, completed_at: iso(5 + i * 9), created_at: iso(30 + i), updated_at: iso(5 + i), review: i % 2 ? null : "Worth an evening of anyone's time.",
  })));
  const month = new Date(now).toISOString().slice(0, 7);
  const pick = (id, user_id, position, item) => ({ id, user_id, month, position, item_id: item.id, item });
  const by = (slug) => items.find((i) => i.id === `item-${slug}`);
  const logs = [[1, 60], [2, 45], [4, 120], [9, 90], [15, 75], [33, 60], [60, 150], [80, 90], [110, 40], [150, 65]];
  return {
    items: [...items, ...friendItems],
    itemNotes: [["saltmarsh", "Left off at the lighthouse. The key is under the blue boat."], ["the-ninth-lantern", "Play the second ending before starting the sequel."]]
      .map(([slug, notes]) => ({ item_id: `item-${slug}`, user_id: me.id, notes, updated_at: iso(1) })),
    goals: [{ user_id: me.id, year, scope: "all", target: 16 }, { user_id: me.id, year, scope: "game", target: 5 }],
    diaryEntries: logs.filter(([d]) => day(d).startsWith(`${year}-`)).map(([d, minutes], i) => ({ id: `log-${i}`, item_id: i % 3 ? "item-saltmarsh" : "item-the-ninth-lantern", user_id: me.id, logged_on: day(d), minutes, rating: null, note: i === 2 ? "Found the second harbour." : null, is_rewatch: false, finished: false, created_at: iso(d) })),
    watchSessions: [[0, 2], [3, 1], [6, 3], [12, 2], [40, 4]].filter(([d]) => day(d).startsWith(`${year}-`)).map(([d, n], i) => ({ id: `watch-${i}`, item_id: i % 2 ? "item-signal-bloom" : "item-the-weather-room", user_id: me.id, watched_on: day(d), episodes: Array.from({ length: n }, (_, e) => ({ ordinal: e + 1, season: 1, number: e + 1, title: `Chapter ${e + 1}` })), is_rewatch: false, created_at: iso(d) })),
    tables: {
      profiles: [{ ...me, username: "sam", display_name: "Sam Rivers", bio: "Finishing things, slowly." }, ...FRIENDS.map(([id, username, display_name, bio]) => ({ id, username, display_name, bio, avatar_url: null, banner_url: null, home_layout: null }))],
      friendships: FRIENDS.map(([id], i) => ({ id: `fr-${i}`, requester_id: i === 3 ? id : me.id, addressee_id: i === 3 ? me.id : id, status: i === 3 ? "pending" : "accepted", created_at: iso(90 - i), responded_at: i === 3 ? null : iso(80 - i) })),
      top_picks: [
        pick("tp-1", me.id, 1, by("ghosts-of-line-six")), pick("tp-2", me.id, 2, by("the-ninth-lantern")), pick("tp-3", me.id, 3, by("sunday-people")),
        pick("tp-4", FRIENDS[0][0], 1, friendItems[0]), pick("tp-5", FRIENDS[0][0], 2, friendItems[2]),
      ],
      messages: [
        { id: "m-1", sender_id: me.id, recipient_id: FRIENDS[0][0], body: "Have you started Saltmarsh yet?", shared_item: null, created_at: iso(1.2), read_at: iso(1.1) },
        { id: "m-2", sender_id: FRIENDS[0][0], recipient_id: me.id, body: "Tonight! Also, watch this one.", shared_item: { media_type: "movie", external_id: "sample-tin-astronaut", title: "Tin Astronaut", cover_url: url("tin-astronaut"), release_year: 2025, genres: ["Drama"] }, created_at: iso(0.2), read_at: null },
        { id: "m-3", sender_id: FRIENDS[2][0], recipient_id: me.id, body: "That finale.", shared_item: null, created_at: iso(4), read_at: iso(3) },
      ],
      notifications: [
        { id: "n-1", recipient_id: me.id, actor_id: FRIENDS[3][0], type: "friend_request", item_id: null, created_at: iso(0.5), read_at: null },
        { id: "n-2", recipient_id: me.id, actor_id: FRIENDS[0][0], type: "review_comment", item_id: "item-the-ninth-lantern", created_at: iso(2), read_at: iso(1) },
      ],
      shared_items: [["orbiters", 0, "planned"], ["marrow-street", 1, "planned"], ["night-ferry", 0, "completed"]].map(([slug, f, status], i) => {
        const [, media_type, title] = [...LIBRARY, ...FRIEND_TITLES].find(([s]) => s === slug);
        return { id: `shared-${i}`, media_type, external_id: `sample-${slug}`, title, cover_url: url(slug), release_year: 2025, genres: ["Drama"], meta: {}, status, added_by: i % 2 ? FRIENDS[f][0] : me.id, friend_id: i % 2 ? me.id : FRIENDS[f][0], created_at: iso(6 + i), updated_at: iso(i), completed_at: status === "completed" ? iso(3) : null };
      }),
    },
  };
}

/** Answers for the third-party lookups, so nothing leaves the machine. */
export function sampleApi(pathname, params) {
  if (pathname === "/api/episodes") {
    const caughtUp = params.get("id") === "9002";
    return { availability: { aired: caughtUp ? 10 : params.get("id") === "8001" ? 12 : 8, latestAirAt: iso(2), nextAirAt: iso(-5) }, source: "sample" };
  }
  if (pathname === "/api/trending") {
    return { results: FRIEND_TITLES.filter(([, , , look]) => look).concat(LIBRARY.filter(([slug]) => ["orbiters", "velocity-nine", "kite-season"].includes(slug))).map(([slug, , title]) => ({ externalId: `trend-${slug}`, title, coverUrl: url(slug), year: 2026, genres: ["Drama"], meta: {} })) };
  }
  if (pathname === "/api/releases") {
    const type = params.get("type"), ids = (params.get("ids") ?? "").split(",");
    const ep = (externalId, d, season, episode, extra = {}) => ({ type, externalId, at: iso(-d), date: null, vague: null, vagueFrom: null, season, episode, premiere: false, finale: false, region: null, ...extra });
    const all = type === "series" ? [ep("9001", 1, 1, 9), ep("9002", 5, 2, 3), ep("9002", 12, 2, 4, { finale: true })] : type === "anime" ? [ep("8001", 2, null, 13), ep("8001", 9, null, 14)] : [];
    return { releases: all.filter((r) => ids.includes(r.externalId)), failed: [] };
  }
  return null;
}
