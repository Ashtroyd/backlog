import { createHash } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { SteamGame } from "../steam-sync";

/** Valve's Web API. Overridable so the offline review harness can stand in for it. */
const steamBase = () => process.env.STEAM_API_BASE ?? "https://api.steampowered.com";
export const steamKey = () => process.env.STEAM_API_KEY ?? null;

async function steamJson(path: string, params: Record<string, string>) {
  const url = new URL(steamBase().replace(/\/+$/, "") + path);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  url.searchParams.set("key", steamKey() ?? "");
  url.searchParams.set("format", "json");
  const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`steam_${res.status}`);
  return res.json();
}

/** Accepts a vanity name, a SteamID64, or a full profile URL; resolves to a SteamID64. */
export async function resolveSteamId(input: string): Promise<string | null> {
  const cleaned = input
    .trim()
    .replace(/^https?:\/\/(www\.)?steamcommunity\.com\//i, "")
    .replace(/[?#].*$/, "")
    .replace(/\/+$/, "")
    .trim();
  const profileMatch = cleaned.match(/^profiles\/(\d{17})$/i);
  if (profileMatch) return profileMatch[1];
  if (/^\d{17}$/.test(cleaned)) return cleaned;
  const idMatch = cleaned.match(/^id\/([^/]+)$/i);
  const vanity = idMatch ? idMatch[1] : cleaned;
  if (!/^[\w-]{2,64}$/.test(vanity)) return null;
  const data = await steamJson("/ISteamUser/ResolveVanityURL/v0001/", { vanityurl: vanity });
  return data?.response?.success === 1 ? String(data.response.steamid) : null;
}

type OwnedGame = { appid: number | string; name?: string; playtime_forever?: number; playtime_2weeks?: number; rtime_last_played?: number };

/** Lifetime playtime for every game; `null` when the profile's game details are private. */
export async function fetchOwnedGames(steamId: string): Promise<SteamGame[] | null> {
  const data = await steamJson("/IPlayerService/GetOwnedGames/v0001/", {
    steamid: steamId, include_appinfo: "1", include_played_free_games: "1",
  });
  const games = data?.response?.games as OwnedGame[] | undefined;
  if (!games) return null;
  return games
    .filter((g) => g && g.appid != null && g.name)
    .map((g) => ({
      appid: String(g.appid),
      name: String(g.name).slice(0, 300),
      minutes: Math.max(0, Math.round(g.playtime_forever ?? 0)),
      lastPlayed: Math.max(0, g.rtime_last_played ?? 0),
      recentMinutes: Math.max(0, Math.round(g.playtime_2weeks ?? 0)),
    }));
}

export async function fetchPlayerSummary(steamId: string): Promise<{ name: string | null; avatar: string | null }> {
  try {
    const data = await steamJson("/ISteamUser/GetPlayerSummaries/v0002/", { steamids: steamId });
    const player = data?.response?.players?.[0];
    return {
      name: typeof player?.personaname === "string" ? player.personaname.slice(0, 64) : null,
      avatar: typeof player?.avatarfull === "string" && player.avatarfull.length <= 500 ? player.avatarfull : null,
    };
  } catch {
    return { name: null, avatar: null };
  }
}

/**
 * A Supabase client acting as the caller, from their access token, so every
 * read and write goes through row level security. `null` if the token isn't valid.
 */
export async function clientForRequest(request: Request): Promise<{ db: SupabaseClient; userId: string } | null> {
  const token = request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!token) return null;
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) return null;
  return { db, userId: data.user.id };
}

/** A stable UUID for a planned diary entry, so a repeated sync is harmless. */
export function entryId(userId: string, key: string): string {
  const h = createHash("sha256").update(`steam:${userId}:${key}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-${((parseInt(h[16], 16) & 3) | 8).toString(16)}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
