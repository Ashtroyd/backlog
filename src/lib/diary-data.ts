import type { SupabaseClient } from "@supabase/supabase-js";
import { monthRange, type DiaryEntry, type DiaryItem, type DiaryWatchSession } from "./diary";

const PAGE = 1000;

export async function all<T>(query: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: unknown }>): Promise<T[]> {
  const rows: T[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await query(offset, offset + PAGE - 1);
    if (error) throw error;
    rows.push(...((data ?? []) as T[]));
    if (!data || data.length < PAGE) return rows;
  }
}

/**
 * One month of the diary: Log entries, episode sessions, and the titles they
 * refer to (plus anything completed that month). Items come from one query
 * of the library's small columns rather than per-row joins.
 */
export async function loadDiaryMonth(client: SupabaseClient, userId: string, month: string) {
  const { first, last } = monthRange(month);
  const signal = () => AbortSignal.timeout(8000);
  const [entries, sessions, items] = await Promise.all([
    all<DiaryEntry>((from, to) => client.from("diary_entries")
      .select("id,item_id,logged_on,minutes,rating,note,is_rewatch,finished,created_at")
      .eq("user_id", userId).gte("logged_on", first).lte("logged_on", last)
      .order("logged_on", { ascending: false }).order("id").range(from, to).abortSignal(signal())),
    all<DiaryWatchSession>((from, to) => client.from("episode_watch_sessions")
      .select("id,item_id,watched_on,episodes,is_rewatch,created_at")
      .eq("user_id", userId).gte("watched_on", first).lte("watched_on", last)
      .order("watched_on", { ascending: false }).order("id").range(from, to).abortSignal(signal())),
    all<DiaryItem>((from, to) => client.from("items")
      .select("id,title,cover_url,media_type,status,completed_at")
      .eq("user_id", userId).order("id").range(from, to).abortSignal(signal())),
  ]);
  return { entries, sessions, items };
}

export async function deleteDiaryEntry(client: SupabaseClient, id: string): Promise<{ error: string | null }> {
  const { error } = await client.from("diary_entries").delete().eq("id", id);
  return { error: error?.message ?? null };
}
