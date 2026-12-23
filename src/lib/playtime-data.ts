import type { SupabaseClient } from "@supabase/supabase-js";
import { monthRange } from "./diary";
import { all } from "./diary-data";
import type { PlaytimeEntry, PlaytimeItem } from "./playtime";
import type { PlaytimeRow } from "./steam-sync";

const signal = () => AbortSignal.timeout(10000);

/** Steam's totals and last-played dates as of the last sync (none when Steam isn't linked). */
export const loadSteamPlaytime = (client: SupabaseClient, userId: string) =>
  all<PlaytimeRow>((from, to) => client.from("steam_playtime")
    .select("appid,name,minutes,last_played,dismissed")
    .eq("user_id", userId).order("appid").range(from, to).abortSignal(signal()));

/** What one month's playtime is built from. */
export async function loadMonthPlaytime(client: SupabaseClient, userId: string, month: string) {
  const { first, last } = monthRange(month);
  const [entries, items, steam] = await Promise.all([
    all<PlaytimeEntry>((from, to) => client.from("diary_entries")
      .select("id,item_id,logged_on,minutes")
      .eq("user_id", userId).gte("logged_on", first).lte("logged_on", last)
      .order("id").range(from, to).abortSignal(signal())),
    all<PlaytimeItem>((from, to) => client.from("items")
      .select("id,external_id,title,cover_url,media_type,is_private")
      .eq("user_id", userId).eq("media_type", "game").order("id").range(from, to).abortSignal(signal())),
    loadSteamPlaytime(client, userId),
  ]);
  return { entries, items, steam };
}
