import type { SupabaseClient } from "@supabase/supabase-js";
import type { BacklogItem } from "./types";
import type { Goal, GoalScope } from "./goals";

export type GoalItem = Pick<BacklogItem, "status" | "completed_at" | "media_type">;

const PAGE = 1000;

/** A year's goals, plus the titles finished that year (UTC) to count against them. */
export async function loadGoalYear(client: SupabaseClient, userId: string, year: number) {
  const signal = () => AbortSignal.timeout(8000);
  const goalsQuery = client.from("goals").select("year,scope,target")
    .eq("user_id", userId).eq("year", year).abortSignal(signal());
  const items: GoalItem[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await client.from("items").select("id,status,completed_at,media_type")
      .eq("user_id", userId).eq("status", "completed")
      .gte("completed_at", `${year}-01-01T00:00:00Z`).lt("completed_at", `${year + 1}-01-01T00:00:00Z`)
      .order("id").range(from, from + PAGE - 1).abortSignal(signal());
    if (error) throw error;
    items.push(...((data ?? []) as GoalItem[]));
    if (!data || data.length < PAGE) break;
  }
  const { data: goals, error } = await goalsQuery;
  if (error) throw error;
  return { goals: (goals ?? []) as Goal[], items };
}

/**
 * Save a year's targets in one go: set ones are upserted, cleared ones are
 * deleted. Returns the first error, if any.
 */
export async function saveGoalYear(
  client: SupabaseClient,
  userId: string,
  year: number,
  targets: Partial<Record<GoalScope, number | null>>,
): Promise<{ error: string | null }> {
  const set = Object.entries(targets).filter(([, t]) => t != null) as [GoalScope, number][];
  const cleared = Object.entries(targets).filter(([, t]) => t == null).map(([s]) => s as GoalScope);
  const now = new Date().toISOString();
  if (set.length) {
    const { error } = await client.from("goals").upsert(
      set.map(([scope, target]) => ({ user_id: userId, year, scope, target, updated_at: now })),
      { onConflict: "user_id,year,scope" },
    );
    if (error) return { error: error.message };
  }
  if (cleared.length) {
    const { error } = await client.from("goals").delete()
      .eq("user_id", userId).eq("year", year).in("scope", cleared);
    if (error) return { error: error.message };
  }
  return { error: null };
}
