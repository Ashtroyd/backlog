import type { BacklogItem, MediaType } from "./types";

export type GoalScope = "all" | MediaType;
export const GOAL_SCOPES: GoalScope[] = ["all", "game", "movie", "series", "anime"];

/** A row of public.goals. */
export type Goal = { year: number; scope: GoalScope; target: number };

export const SCOPE_NOUN: Record<GoalScope, [string, string]> = {
  all: ["title", "titles"],
  game: ["game", "games"],
  movie: ["film", "films"],
  series: ["series", "series"],
  anime: ["anime", "anime"],
};

export function goalNoun(scope: GoalScope, n: number): string {
  return SCOPE_NOUN[scope][n === 1 ? 0 : 1];
}

/**
 * How much of `year` has gone by at `now`, 0–1, in UTC like the recaps.
 * Past years are 1, future years 0.
 */
export function yearFraction(year: number, now = new Date()): number {
  const start = Date.UTC(year, 0, 1);
  const end = Date.UTC(year + 1, 0, 1);
  return Math.min(1, Math.max(0, (now.getTime() - start) / (end - start)));
}

export type GoalProgress = {
  goal: Goal;
  done: number;
  /** Where a steady pace would be by now. */
  expected: number;
  /** done − expected, rounded; positive means ahead. */
  delta: number;
  /** One short line: "Done", "On pace", "2 ahead of pace", "3 behind pace". */
  status: string;
};

/** Completions that count toward a goal: finished in that (UTC) year, in scope. */
export function countTowardGoal(
  items: Pick<BacklogItem, "status" | "completed_at" | "media_type">[],
  goal: Pick<Goal, "year" | "scope">,
): number {
  return items.filter((i) =>
    i.status === "completed" &&
    i.completed_at != null &&
    new Date(i.completed_at).getUTCFullYear() === goal.year &&
    (goal.scope === "all" || i.media_type === goal.scope),
  ).length;
}

export function goalProgress(
  goal: Goal,
  items: Pick<BacklogItem, "status" | "completed_at" | "media_type">[],
  now = new Date(),
): GoalProgress {
  const done = countTowardGoal(items, goal);
  const fraction = yearFraction(goal.year, now);
  const expected = goal.target * fraction;
  const delta = Math.round(done - expected);
  let status: string;
  if (done >= goal.target) status = "Done";
  else if (fraction >= 1) status = `Finished ${done} of ${goal.target}`;
  else if (delta === 0) status = "On pace";
  else status = `${Math.abs(delta)} ${delta > 0 ? "ahead of" : "behind"} pace`;
  return { goal, done, expected, delta, status };
}

/** Goals in a steady order: the overall goal first, then by media type. */
export function sortGoals<T extends Pick<Goal, "scope">>(goals: T[]): T[] {
  return [...goals].sort((a, b) => GOAL_SCOPES.indexOf(a.scope) - GOAL_SCOPES.indexOf(b.scope));
}
