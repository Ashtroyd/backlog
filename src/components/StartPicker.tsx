"use client";

import { useEffect, useMemo, useState } from "react";
import { fetchAllMyItems } from "@/lib/backlog-store";
import { findStarterPicks, rotateStarterPicks, STARTER_MOODS, type StarterPreferences } from "@/lib/start-picker";
import type { BacklogItem } from "@/lib/types";
import { SECTION_BY_MEDIA } from "@/lib/sections";
import { Modal } from "./Modal";
import { CoverImage } from "./CoverImage";
import { ChevronRightIcon } from "./icons";
import { PullDown } from "./ui/Controls";
import { EmptyState, Notice } from "./ui/Feedback";
import { SheetBar } from "./ui/SheetBar";

export default function StartPicker({ open, userId, onClose, onChoose }: { open: boolean; userId: string; onClose: () => void; onChoose: (item: BacklogItem) => void }) {
  const [items, setItems] = useState<BacklogItem[] | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [preferences, setPreferences] = useState<StarterPreferences>({ media: "any", minutes: null, mood: "any", includePaused: false });
  const [offset, setOffset] = useState(0);
  useEffect(() => {
    if (!open) return;
    let active = true;
    fetchAllMyItems(userId).then((rows) => { if (active) { setItems(rows); setError(false); } }).catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [userId, attempt, open]);
  function change(next: Partial<StarterPreferences>) { setPreferences((current) => ({ ...current, ...next })); setOffset(0); }
  const candidates = useMemo(() => findStarterPicks(items ?? [], preferences), [items, preferences]);
  const picks = rotateStarterPicks(candidates, offset);
  return <Modal open={open} onClose={onClose} sheet>
    <SheetBar title="What should I start?" onClose={onClose} closeLabel="Done" />
    <div className="space-y-6 px-4 pb-6 pt-1">
      <p className="text-center text-subhead text-muted">A few picks from your own backlog.</p>
      <div className="list-group">
        <label className="form-row"><span className="form-label">In the mood for</span><PullDown value={preferences.media} onChange={(e) => change({ media: e.target.value as StarterPreferences["media"] })}><option value="any">Anything</option><option value="game">A game</option><option value="movie">A film</option><option value="series">A series</option><option value="anime">Anime</option></PullDown></label>
        <label className="form-row"><span className="form-label">Time available</span><PullDown value={preferences.minutes ?? "any"} onChange={(e) => change({ minutes: e.target.value === "any" ? null : Number(e.target.value) as 30 | 60 | 120 })}><option value="any">No limit</option><option value="30">30 minutes</option><option value="60">An hour</option><option value="120">Two hours</option></PullDown></label>
        <label className="form-row"><span className="form-label">Include paused titles</span><input type="checkbox" checked={preferences.includePaused} onChange={(e) => change({ includePaused: e.target.checked })} className="switch" /></label>
      </div>
      <fieldset className="min-w-0"><legend className="type-footnote px-4 font-semibold">What sounds good?</legend><div className="word-filter mt-1 [--gutter:1rem] lg:mt-2">{STARTER_MOODS.map((mood) => <button key={mood.value} type="button" aria-pressed={preferences.mood === mood.value} onClick={() => change({ mood: mood.value })}><span>{mood.label}</span></button>)}</div></fieldset>
      <div aria-live="polite" aria-busy={items === null && !error}>
        {error ? <Notice kind="error" action={<button type="button" onClick={() => { setError(false); setAttempt((n) => n + 1); }} className="btn">Try again</button>}>Your library couldn’t load. Check your connection and try again.</Notice>
          : items === null ? <p className="py-6 text-center text-subhead text-muted">Finding your next pick…</p>
          : !items.some((item) => item.status === "backlog" || item.status === "on_hold") ? <EmptyState as="p" title="Nothing waiting to start." className="py-6">Add a title to your backlog, then come back for a pick.</EmptyState>
          : !picks.length ? <EmptyState as="p" title="No matches for this combination." className="py-6" action={<button type="button" onClick={() => { setPreferences({ media: "any", minutes: null, mood: "any", includePaused: true }); setOffset(0); }} className="btn">Show all waiting titles</button>}>Try another mood, allow more time, or include paused titles. Mood filters use saved genres; short sessions leave out films.</EmptyState>
          : <><p className="type-footnote px-4 pb-2">{candidates.length} matching {candidates.length === 1 ? "title" : "titles"} · tap a pick to see details</p><div className="list-group">{picks.map((pick) => <button type="button" key={pick.item.id} onClick={() => onChoose(pick.item)} className="list-row items-start! py-3! [--inset:5.75rem]"><div className="relative aspect-[2/3] w-16 shrink-0 overflow-hidden rounded-thumb shadow-poster"><CoverImage src={pick.item.cover_url} title={pick.item.title} sizes="64px" /></div><div className="min-w-0 flex-1"><p className="type-footnote">{SECTION_BY_MEDIA[pick.item.media_type].label}</p><h3 className="font-semibold text-ink">{pick.item.title}</h3><p className="mt-1 text-footnote text-body">{pick.reasons.join(" ")}</p><p className="type-footnote mt-1">{pick.timeNote}</p></div><ChevronRightIcon aria-hidden className="-mr-1 h-4 w-4 shrink-0 self-center text-muted/75" /></button>)}</div><button type="button" disabled={candidates.length <= 1} onClick={() => setOffset((value) => value + (candidates.length > 3 ? 3 : 1))} className="btn btn-large mt-4 w-full">See other picks</button></>}
      </div>
      <p className="type-footnote px-4">Uses your saved genres, pinned titles and highly rated favourites. Time is a session guide, not a verified runtime. Titles dated after this year are left out.</p>
    </div>
  </Modal>;
}
