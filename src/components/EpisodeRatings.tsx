"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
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
import { ChevronRightIcon, PencilIcon } from "./icons";
import { ListGroup } from "./ui/List";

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
    <div className="form-text">
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={1000}
        rows={2}
        autoFocus
        aria-label={label}
        placeholder="What stood out?"
        className="form-area min-h-0 pl-8"
      />
      <div className="flex justify-end gap-2 px-4 pb-3 pt-2">
        <button type="button" onClick={onCancel} className="btn">Cancel</button>
        <button type="button" onClick={() => onSave(text.trim() ? text.trim() : null)} className="btn text-accent">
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
    <li>
      <div className="list-row min-h-15 gap-1 py-1 pl-8 pr-2 [--inset:2rem] lg:min-h-12">
        <p className="line-clamp-2 min-w-0 flex-1">
          <span className="tabular-nums">{label}</span>
          {title && <span className="text-muted"> · {title}</span>}
        </p>
        <StarRating value={row?.rating ?? null} onChange={onRate} size={20} label={`Rating for ${label}`} />
        <button
          type="button"
          onClick={onEdit}
          aria-label={row?.note ? `Edit note for ${label}` : `Add a note for ${label}`}
          aria-expanded={editing}
          className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-accent-icon hover:bg-fill active:bg-fill-strong lg:h-9 lg:w-9"
        >
          <PencilIcon aria-hidden className="h-[1.125rem] w-[1.125rem]" />
        </button>
      </div>
      {row?.note && !editing && <p className="type-secondary -mt-1.5 whitespace-pre-line pb-3 pl-8 pr-4 text-body">{row.note}</p>}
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
    <ListGroup
      as="ul"
      label="Episodes & seasons"
      heading={<>Episodes &amp; seasons</>}
      trailing="Only you can see this"
      footnote={
        summary && summary.rated > 0
          ? <p>
              {summary.rated} rated · average {summary.average?.toFixed(1)}
              {summary.best && ` · favourite ${label(summary.best)}${summary.best.title ? ` “${summary.best.title}”` : ""}`}
            </p>
          : <p>Rate the episodes you&rsquo;ve watched, or a whole season.</p>
      }
    >
      {failed ? (
        <li role="alert" className="list-row">
          <span className="min-w-0 flex-1">Couldn’t load your episode ratings.</span>{" "}
          <button type="button" onClick={() => { setFailed(false); setAttempt((n) => n + 1); }} className="btn-plain">
            Try again
          </button>
        </li>
      ) : !ratings || (loading && progress > 0) ? (
        <li role="status" className="list-row text-muted">Loading episodes…</li>
      ) : progress === 0 ? (
        <li className="list-row type-secondary py-3">Log an episode to start rating.</li>
      ) : (
        groups.map((group) => {
          const isOpen = openIds.has(group.id);
          return (
            <Fragment key={group.id}>
              <li>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => {
                    const next = new Set(openIds);
                    if (isOpen) next.delete(group.id);
                    else next.add(group.id);
                    setOpen(next);
                  }}
                  className="list-row"
                >
                  <span className="min-w-0 flex-1 font-semibold">{group.label}</span>
                  <span className="type-footnote flex items-center gap-2">
                    {group.average != null && (
                      <span className="tabular-nums">★ {group.average.toFixed(1)} · {group.rated}/{group.episodes.length}</span>
                    )}
                    <ChevronRightIcon aria-hidden className={`-mr-1 h-4 w-4 motion-safe:transition-transform ${isOpen ? "rotate-90" : ""}`} />
                  </span>
                </button>
              </li>
              {/* Rows render only while open, so a 1,000-episode show stays light. */}
              {isOpen && group.season != null && row("season", group.season, `Season ${group.season} overall`, null)}
              {isOpen && [...group.episodes].reverse().map((e) => row("episode", e.ordinal, label(e), e.title))}
            </Fragment>
          );
        })
      )}
    </ListGroup>
  );
}
