"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { loadGoalYear, saveGoalYear, type GoalItem } from "@/lib/goals-data";
import { GOAL_SCOPES, goalNoun, goalProgress, sortGoals, yearFraction, type Goal, type GoalScope } from "@/lib/goals";
import { toast } from "@/lib/toast-bus";
import { Modal } from "./Modal";
import { ProgressBar } from "./ui/Feedback";
import { SectionHeading } from "./ui/List";
import { SheetBar } from "./ui/SheetBar";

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
 * pace would be today. The status line says the same in words. Brings its own
 * group and footnote, so put it straight under a heading.
 */
export function GoalBars({ goals, items, now = new Date() }: { goals: Goal[]; items: GoalItem[]; now?: Date }) {
  const showPace = yearFraction(goals[0]?.year ?? now.getUTCFullYear(), now) < 1;
  return (
    <>
      <ul className="list-group">
        {sortGoals(goals).map((goal) => {
          const p = goalProgress(goal, items, now);
          const met = p.done >= goal.target;
          return (
            <li key={goal.scope} className="list-row block py-3.5 lg:py-3">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <span>{SCOPE_LABEL[goal.scope]}</span>
                <span className="type-secondary tabular-nums">
                  <span className="font-semibold text-ink">{p.done}</span> of {goal.target} {goalNoun(goal.scope, goal.target)}
                </span>
              </div>
              <div
                className="mb-2 mt-2.5"
                role="progressbar"
                aria-label={`${SCOPE_LABEL[goal.scope]} goal`}
                aria-valuemin={0}
                aria-valuemax={goal.target}
                aria-valuenow={Math.min(p.done, goal.target)}
                aria-valuetext={`${p.done} of ${goal.target}, ${p.status.toLowerCase()}`}
              >
                <ProgressBar
                  value={p.done}
                  max={goal.target}
                  mark={showPace && !met && p.expected > 0 ? p.expected : undefined}
                  done={met}
                  size={6}
                />
              </div>
              <p className={`type-footnote ${met ? "font-semibold text-done" : ""}`}>
                {met ? `Goal met${p.done > goal.target ? `, ${p.done - goal.target} over` : ""}` : p.status}
              </p>
            </li>
          );
        })}
      </ul>
      {showPace && (
        <p className="type-footnote mt-2 flex items-center gap-2 px-4">
          <span aria-hidden className="inline-block h-3 border-l-[1.5px] border-dashed border-label-2" />
          Pace: where you&rsquo;d be today finishing at a steady rate.
        </p>
      )}
    </>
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
    <section aria-labelledby="goals-heading" className="mt-7 lg:mt-9">
      <SectionHeading
        id="goals-heading"
        trailing={
          <>
            <Link href="/year" className="btn-plain">Your year</Link>
            <button type="button" onClick={onEdit} className="btn-plain">Edit</button>
          </>
        }
      >
        {year} goals
      </SectionHeading>
      <GoalBars goals={goals} items={items} />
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
      <SheetBar title={`${year} goals`} onClose={onClose} closeLabel="Close goals" closeDisabled={saving} />
      <form onSubmit={submit} className="px-4 pb-6 pt-1 lg:px-6">
        <p className="type-footnote px-4 pb-3">How many do you want to finish this year? Leave any blank.</p>
        <div className="list-group">
          {GOAL_SCOPES.map((s) => (
            <label key={s} className="form-row">
              <span className="form-label flex-1">{SCOPE_LABEL[s]}</span>
              <input
                inputMode="numeric"
                value={values[s]}
                onChange={(e) => setValues((v) => ({ ...v, [s]: e.target.value.replace(/[^\d]/g, "").slice(0, 5) }))}
                placeholder="–"
                aria-label={`${SCOPE_LABEL[s]} target`}
                aria-invalid={parsed[s] === "invalid"}
                className="value-field w-18 text-right"
              />
              <span className="type-footnote w-12">{goalNoun(s, 2)}</span>
            </label>
          ))}
        </div>
        {invalid && <p role="alert" className="mt-2 px-4 text-footnote text-danger">Targets go from 1 to 10,000.</p>}
        <p className="type-footnote mt-2 px-4">
          Titles count when you mark them completed. &ldquo;Everything&rdquo; counts all types together.
        </p>
        {error && <p role="alert" className="mt-2 px-4 text-footnote text-danger">{error}</p>}

        <button type="submit" disabled={saving || invalid} className="btn btn-large btn-prominent mt-6 w-full">
          {saving ? "Saving…" : "Save Goals"}
        </button>
      </form>
    </Modal>
  );
}
