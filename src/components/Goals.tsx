"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { loadGoalYear, saveGoalYear, type GoalItem } from "@/lib/goals-data";
import { GOAL_SCOPES, goalNoun, goalProgress, sortGoals, yearFraction, type Goal, type GoalScope } from "@/lib/goals";
import { toast } from "@/lib/toast-bus";
import { Modal } from "./Modal";
import { XIcon } from "./icons";

const SCOPE_LABEL: Record<GoalScope, string> = {
  all: "Everything",
  game: "Games",
  movie: "Films",
  series: "Series",
  anime: "Anime",
};

/** This year's goals and finishes; `null` until loaded, and on a failed load. */
export function useGoalYear(userId: string | null, year = new Date().getUTCFullYear()) {
  const [state, setState] = useState<{ goals: Goal[]; items: GoalItem[] } | null>(null);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!userId) return;
    let live = true;
    loadGoalYear(supabase, userId, year)
      .then((r) => { if (live) setState(r); })
      .catch(() => {});
    return () => { live = false; };
  }, [userId, year, version]);
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  return { goals: state?.goals ?? null, items: state?.items ?? [], reload, year };
}

/**
 * One bar per goal: how many are done, and a dashed marker at where a steady
 * pace would be today. The status line says the same in words.
 */
export function GoalBars({ goals, items, now = new Date() }: { goals: Goal[]; items: GoalItem[]; now?: Date }) {
  const showPace = yearFraction(goals[0]?.year ?? now.getUTCFullYear(), now) < 1;
  return (
    <ul className="space-y-4">
      {sortGoals(goals).map((goal) => {
        const p = goalProgress(goal, items, now);
        const filled = Math.min(1, p.done / goal.target);
        const pace = Math.min(1, p.expected / goal.target);
        const met = p.done >= goal.target;
        return (
          <li key={goal.scope}>
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-subhead font-medium text-ink">{SCOPE_LABEL[goal.scope]}</span>
              <span className="text-subhead tabular-nums text-body">
                <span className="font-semibold text-ink">{p.done}</span> of {goal.target} {goalNoun(goal.scope, goal.target)}
              </span>
            </div>
            <div
              className="relative mt-2 h-2 rounded-full bg-line"
              role="progressbar"
              aria-label={`${SCOPE_LABEL[goal.scope]} goal`}
              aria-valuemin={0}
              aria-valuemax={goal.target}
              aria-valuenow={Math.min(p.done, goal.target)}
              aria-valuetext={`${p.done} of ${goal.target}, ${p.status.toLowerCase()}`}
            >
              {filled > 0 && (
                <div
                  className={`absolute inset-y-0 left-0 rounded-full ${met ? "bg-sage" : "bg-accent"}`}
                  style={{ width: `${filled * 100}%` }}
                />
              )}
              {showPace && !met && pace > 0 && (
                <div
                  aria-hidden
                  className="absolute -top-1 -bottom-1 border-l-[1.5px] border-dashed border-muted"
                  style={{ left: `${pace * 100}%` }}
                />
              )}
            </div>
            <p className={`mt-1.5 text-footnote ${met ? "font-medium text-ink" : "text-muted"}`}>
              {met ? `Goal met${p.done > goal.target ? `, ${p.done - goal.target} over` : ""}` : p.status}
            </p>
          </li>
        );
      })}
    </ul>
  );
}

/** Home card: this year's goals, with a way to change them. */
export function GoalsCard({
  goals,
  items,
  year,
  onEdit,
}: {
  goals: Goal[];
  items: GoalItem[];
  year: number;
  onEdit: () => void;
}) {
  return (
    <section aria-labelledby="goals-heading" className="mt-8 rounded-2xl bg-surface p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 id="goals-heading" className="font-display text-xl font-bold text-ink">{year} goals</h2>
        <div className="flex items-center gap-1">
          <Link href="/year" className="flex min-h-11 items-center px-2 text-subhead text-accent hover:text-accent-hover">
            Your year
          </Link>
          <button type="button" onClick={onEdit} className="min-h-11 px-2 text-subhead text-accent hover:text-accent-hover">
            Edit
          </button>
        </div>
      </div>
      <GoalBars goals={goals} items={items} />
      <p className="mt-4 flex items-center gap-2 text-footnote text-muted">
        <span aria-hidden className="inline-block h-3 border-l-[1.5px] border-dashed border-muted" />
        Pace: where you&rsquo;d be today finishing at a steady rate.
      </p>
    </section>
  );
}

function parseTarget(raw: string): number | null | "invalid" {
  if (!raw.trim()) return null;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 && n <= 10000 ? n : "invalid";
}

/** Set, change or clear a year's targets: overall and per type. */
export function GoalSheet({
  userId,
  year,
  goals,
  onClose,
  onSaved,
}: {
  userId: string;
  year: number;
  goals: Goal[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [values, setValues] = useState<Record<GoalScope, string>>(() => {
    const v = { all: "", game: "", movie: "", series: "", anime: "" };
    for (const g of goals) v[g.scope] = String(g.target);
    return v;
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const parsed = Object.fromEntries(GOAL_SCOPES.map((s) => [s, parseTarget(values[s])])) as Record<GoalScope, number | null | "invalid">;
  const invalid = GOAL_SCOPES.some((s) => parsed[s] === "invalid");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving || invalid) return;
    // Only send what changed: new or different targets, and cleared ones.
    const had = new Map(goals.map((g) => [g.scope, g.target]));
    const changes: Partial<Record<GoalScope, number | null>> = {};
    for (const s of GOAL_SCOPES) {
      const next = parsed[s] as number | null;
      if (next !== (had.get(s) ?? null)) changes[s] = next;
    }
    if (!Object.keys(changes).length) { onClose(); return; }
    setSaving(true);
    setError(null);
    const { error } = await saveGoalYear(supabase, userId, year, changes).catch(() => ({ error: "network" }));
    setSaving(false);
    if (error) { setError("Your goals didn't save. Check your connection and try again."); return; }
    toast("success", Object.values(changes).every((t) => t == null) ? "Goals cleared" : "Goals saved");
    onSaved();
    onClose();
  }

  return (
    <Modal open onClose={() => { if (!saving) onClose(); }} sheet>
      <form onSubmit={submit} className="px-5 py-6 sm:px-7">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl font-bold text-ink">{year} goals</h2>
            <p className="mt-1 text-subhead text-muted">How many do you want to finish this year? Leave any blank.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Close goals"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-ivory disabled:opacity-50"
          >
            <XIcon className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 divide-y divide-line overflow-hidden rounded-xl bg-ivory">
          {GOAL_SCOPES.map((s) => (
            <label key={s} className="flex min-h-12 items-center justify-between gap-3 px-4">
              <span className="text-subhead text-ink">{SCOPE_LABEL[s]}</span>
              <span className="flex items-center gap-2">
                <input
                  inputMode="numeric"
                  value={values[s]}
                  onChange={(e) => setValues((v) => ({ ...v, [s]: e.target.value.replace(/[^\d]/g, "").slice(0, 5) }))}
                  placeholder="–"
                  aria-label={`${SCOPE_LABEL[s]} target`}
                  aria-invalid={parsed[s] === "invalid"}
                  className="min-h-9 w-20 rounded-lg bg-surface px-2 text-right text-subhead tabular-nums text-ink outline-none placeholder:text-muted focus-visible:ring-2 focus-visible:ring-accent/30"
                />
                <span className="w-12 text-footnote text-muted">{goalNoun(s, 2)}</span>
              </span>
            </label>
          ))}
        </div>
        {invalid && <p className="mt-3 text-footnote text-danger">Targets go from 1 to 10,000.</p>}
        <p className="mt-3 text-footnote text-muted">
          Titles count when you mark them completed. &ldquo;Everything&rdquo; counts all types together.
        </p>
        {error && <p role="alert" className="mt-3 text-footnote text-danger">{error}</p>}

        <button
          type="submit"
          disabled={saving || invalid}
          className="mt-5 min-h-12 w-full rounded-xl bg-accent-fill text-subhead font-semibold text-white transition-colors hover:bg-accent-fill-hover disabled:opacity-50"
        >
          {saving ? "Saving…" : "Save Goals"}
        </button>
      </form>
    </Modal>
  );
}
