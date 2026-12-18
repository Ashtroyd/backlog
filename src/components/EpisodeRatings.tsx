"use client";

import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/lib/backlog-store";
import { supabase } from "@/lib/supabase";
import { toast } from "@/lib/toast-bus";
import { episodeLabel, type WatchEpisode } from "@/lib/watch-history";
import { useEpisodeCatalogue } from "@/lib/use-episode-catalogue";
import {
  groupWatchedEpisodes,
  ratingId,
  ratingSummary,
  toRatingMap,
  type EpisodeRating,
  type RatingKind,
  type RatingMap,
} from "@/lib/episode-ratings";
import type { BacklogItem } from "@/lib/types";
import { StarRating } from "./StarRating";
import { PencilIcon } from "./icons";

type Change = { rating?: number | null; note?: string | null };

/** Inline note editor under a row; Save sends, Cancel puts it back. */
function NoteEditor({
  initial,
  label,
  onSave,
  onCancel,
}: {
  initial: string;
  label: string;
  onSave: (note: string | null) => void;
  onCancel: () => void;
}) {
  const [text, setText] = useState(initial);
  return (
    <div className="mt-2">
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={1000}
        rows={2}
        autoFocus
        aria-label={label}
        placeholder="What stood out?"
        className="block w-full resize-none rounded-lg bg-surface px-3 py-2 text-subhead text-ink outline-none placeholder:text-muted focus-visible:ring-2 focus-visible:ring-accent/30"
      />
      <div className="mt-1 flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="min-h-11 px-3 text-subhead text-muted">Cancel</button>
        <button
          type="button"
          onClick={() => onSave(text.trim() ? text.trim() : null)}
          className="min-h-11 px-3 text-subhead font-semibold text-accent"
        >
          Save
        </button>
      </div>
    </div>
  );
}

function RatingRow({
  label,
  title,
  row,
  editing,
  onRate,
  onEdit,
  onNote,
  onCancel,
}: {
  label: string;
  title: string | null;
  row: EpisodeRating | undefined;
  editing: boolean;
  onRate: (v: number | null) => void;
  onEdit: () => void;
  onNote: (note: string | null) => void;
  onCancel: () => void;
}) {
  return (
    <li className="py-2">
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-subhead text-ink">
            <span className="tabular-nums">{label}</span>
            {title && <span className="text-muted"> · {title}</span>}
          </p>
        </div>
        <StarRating value={row?.rating ?? null} onChange={onRate} size={18} label={`Rating for ${label}`} />
        <button
          type="button"
          onClick={onEdit}
          aria-label={row?.note ? `Edit note for ${label}` : `Add a note for ${label}`}
          aria-expanded={editing}
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-surface ${
            row?.note ? "text-accent" : "text-muted"
          }`}
        >
          <PencilIcon className="h-4 w-4" />
        </button>
      </div>
      {row?.note && !editing && <p className="mt-0.5 whitespace-pre-line pr-12 text-footnote text-body">{row.note}</p>}
      {editing && (
        <NoteEditor initial={row?.note ?? ""} label={`Note for ${label}`} onSave={onNote} onCancel={onCancel} />
      )}
    </li>
  );
}

/**
 * Ratings and notes for the episodes you've watched, and for whole seasons.
 * Saves as you tap, like the title's own rating. Only you can see them.
 */
export function EpisodeRatings({ item }: { item: BacklogItem }) {
  const { session } = useAuth();
  const userId = session?.user.id;
  const { catalogue, loading } = useEpisodeCatalogue(item);
  const [ratings, setRatings] = useState<RatingMap | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [open, setOpen] = useState<Set<string> | null>(null);
  const [editing, setEditing] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) return;
    let alive = true;
    void supabase.from("episode_ratings").select("item_id,kind,key,rating,note")
      .eq("user_id", userId).eq("item_id", item.id)
      .then(({ data, error }) => {
        if (!alive) return;
        if (error) setFailed(true);
        else { setRatings(toRatingMap((data ?? []) as EpisodeRating[])); setFailed(false); }
      }, () => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [userId, item.id, attempt]);

  const progress = item.progress ?? 0;
  const groups = useMemo(
    () => (ratings ? groupWatchedEpisodes(progress, catalogue, ratings) : []),
    [progress, catalogue, ratings],
  );
  const summary = useMemo(() => (ratings ? ratingSummary(ratings, catalogue) : null), [ratings, catalogue]);
  // The newest group starts open; after that it's whatever you open.
  const openIds = open ?? new Set(groups.length ? [groups[0].id] : []);

  async function save(kind: RatingKind, key: number, change: Change) {
    if (!userId || !ratings) return;
    const id = ratingId(kind, key);
    const before = ratings.get(id);
    const next: EpisodeRating = {
      item_id: item.id, kind, key,
      rating: change.rating !== undefined ? change.rating : (before?.rating ?? null),
      note: change.note !== undefined ? change.note : (before?.note ?? null),
    };
    const empty = next.rating == null && next.note == null;
    const apply = (row: EpisodeRating | undefined) =>
      setRatings((prev) => {
        const map = new Map(prev ?? []);
        if (row) map.set(id, row);
        else map.delete(id);
        return map;
      });
    apply(empty ? undefined : next);
    const { error } = empty
      ? await supabase.from("episode_ratings").delete().eq("item_id", item.id).eq("kind", kind).eq("key", key)
      : await supabase.from("episode_ratings").upsert(
          { ...next, user_id: userId, updated_at: new Date().toISOString() },
          { onConflict: "item_id,kind,key" },
        );
    if (error) {
      apply(before);
      toast("error", "Couldn't save that rating. Try again.");
    }
  }

  function row(kind: RatingKind, key: number, label: string, title: string | null) {
    const id = ratingId(kind, key);
    return (
      <RatingRow
        key={id}
        label={label}
        title={title}
        row={ratings?.get(id)}
        editing={editing === id}
        onRate={(v) => void save(kind, key, { rating: v })}
        onEdit={() => setEditing(editing === id ? null : id)}
        onNote={(note) => { setEditing(null); void save(kind, key, { note }); }}
        onCancel={() => setEditing(null)}
      />
    );
  }

  const label = (e: WatchEpisode) => episodeLabel(e);

  return (
    <section aria-labelledby={`ep-ratings-${item.id}`} className="mt-6 rounded-xl border border-line bg-ivory/70">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line px-4 py-4">
        <div>
          <h3 id={`ep-ratings-${item.id}`} className="text-subhead font-semibold text-ink">Episodes &amp; seasons</h3>
          {summary && summary.rated > 0 ? (
            <p className="mt-0.5 text-footnote text-muted">
              {summary.rated} rated · average {summary.average?.toFixed(1)}
              {summary.best && ` · favourite ${label(summary.best)}${summary.best.title ? ` “${summary.best.title}”` : ""}`}
            </p>
          ) : (
            <p className="mt-0.5 text-footnote text-muted">Rate the episodes you&apos;ve watched, or a whole season.</p>
          )}
        </div>
        <span className="text-footnote text-muted">Only you can see this</span>
      </div>

      <div className="px-4 py-2">
        {failed ? (
          <p role="alert" className="py-2 text-subhead text-muted">
            Couldn’t load your episode ratings.{" "}
            <button type="button" onClick={() => { setFailed(false); setAttempt((n) => n + 1); }} className="min-h-11 text-accent underline">
              Try again
            </button>
          </p>
        ) : !ratings || (loading && progress > 0) ? (
          <p role="status" className="py-2 text-subhead text-muted">Loading episodes…</p>
        ) : progress === 0 ? (
          <p className="py-2 text-subhead text-muted">Log an episode to start rating.</p>
        ) : (
          <div className="divide-y divide-line">
            {groups.map((group) => {
              const isOpen = openIds.has(group.id);
              return (
                <div key={group.id} className="py-1">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => {
                      const next = new Set(openIds);
                      if (isOpen) next.delete(group.id);
                      else next.add(group.id);
                      setOpen(next);
                    }}
                    className="flex min-h-11 w-full items-center justify-between gap-3 text-left"
                  >
                    <span className="text-subhead font-medium text-ink">{group.label}</span>
                    <span className="flex items-center gap-2 text-footnote text-muted">
                      {group.average != null && (
                        <span className="tabular-nums">★ {group.average.toFixed(1)} · {group.rated}/{group.episodes.length}</span>
                      )}
                      <svg viewBox="0 0 24 24" className={`h-4 w-4 transition-transform ${isOpen ? "rotate-90" : ""}`} fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                        <path d="m9 6 6 6-6 6" />
                      </svg>
                    </span>
                  </button>
                  {/* Rows render only while open, so a 1,000-episode show stays light. */}
                  {isOpen && (
                    <>
                      {group.season != null && (
                        <ul className="mb-1 rounded-lg bg-surface/70 px-3">
                          {row("season", group.season, `Season ${group.season} overall`, null)}
                        </ul>
                      )}
                      <ul className="pb-2">
                        {[...group.episodes].reverse().map((e) => row("episode", e.ordinal, label(e), e.title))}
                      </ul>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
