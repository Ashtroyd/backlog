import type { SupabaseClient } from "@supabase/supabase-js";
import type { DiaryEntry, DiaryWatchSession } from "./diary";
import type { Goal } from "./goals";
import type { StoryItem } from "./year-story";

const PAGE = 1000;

async function all<T>(query: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: unknown }>): Promise<T[]> {
  const rows: T[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await query(offset, offset + PAGE - 1);
    if (error) throw error;
    rows.push(...((data ?? []) as T[]));
    if (!data || data.length < PAGE) return rows;
  }
}

/** Everything the Year in Backlog page needs for one year. */
export async function loadYear(client: SupabaseClient, userId: string, year: number) {
  const first = `${year}-01-01`;
  const last = `${year}-12-31`;
  const signal = () => AbortSignal.timeout(10000);
  const [items, entries, sessions, goals] = await Promise.all([
    // The whole library's small columns: the year picker needs every finish.
    all<StoryItem>((from, to) => client.from("items")
      .select("id,title,cover_url,media_type,status,completed_at,rating,genres,hours_played,is_favorite")
      .eq("user_id", userId).order("id").range(from, to).abortSignal(signal())),
    all<Pick<DiaryEntry, "logged_on" | "minutes">>((from, to) => client.from("diary_entries")
      .select("id,logged_on,minutes")
      .eq("user_id", userId).gte("logged_on", first).lte("logged_on", last)
      .order("id").range(from, to).abortSignal(signal())),
    all<Pick<DiaryWatchSession, "watched_on" | "episodes">>((from, to) => client.from("episode_watch_sessions")
      .select("id,watched_on,episodes")
      .eq("user_id", userId).gte("watched_on", first).lte("watched_on", last)
      .order("id").range(from, to).abortSignal(signal())),
    all<Goal>((from, to) => client.from("goals")
      .select("year,scope,target")
      .eq("user_id", userId).eq("year", year).range(from, to).abortSignal(signal())),
  ]);
  return { items, entries, sessions, goals };
}
