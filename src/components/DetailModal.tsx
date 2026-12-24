"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  STATUS_ORDER,
  statusLabel,
  statusLabelFor,
  type Section,
} from "@/lib/sections";
import { useAuth, type UpdatePatch } from "@/lib/backlog-store";
import { fetchAlsoHave, type AlsoHave } from "@/lib/social";
import { loadMyNote } from "@/lib/item-notes-data";
import { hasShareableTake, itemChips } from "@/lib/chips";
import { todayISODate } from "@/lib/format";
import { nextWatchEpisodes } from "@/lib/watch-history";
import type { BacklogItem, ItemStatus } from "@/lib/types";
import { Modal, SheetDragArea } from "./Modal";
import { EpisodeTracker, numberField } from "./EpisodeTracker";
import { EpisodeRatings } from "./EpisodeRatings";
import { PopoverMenu, useMenu } from "./PopoverMenu";
import { StarRating } from "./StarRating";
import { Avatar } from "./Avatar";
import { CommentThread } from "./CommentThread";
import { ShareToFriendModal } from "./ShareToFriendModal";
import { LogSheet } from "./LogSheet";
import type { DiaryInput } from "@/lib/diary";
import { releaseBadge } from "./ItemCard";
import { CoverImage } from "./CoverImage";
import { ListGroup } from "./ui/List";
import { Notice } from "./ui/Feedback";
import { SheetBar } from "./ui/SheetBar";
import {
  CalendarPlusIcon,
  ChevronRightIcon,
  ChevronUpDownIcon,
  EllipsisIcon,
  EyeOffIcon,
  HeartIcon,
  InfinityIcon,
  MinusIcon,
  PinIcon,
  PlusIcon,
  SendIcon,
  TrashIcon,
} from "./icons";

/** A small neutral label under the title: only for something that's true now. */
function Tag({ icon, children }: { icon?: React.ReactNode; children: React.ReactNode }) {
  return (
    <span className="flex h-6 items-center gap-1 rounded-md bg-fill px-2 text-footnote font-medium text-ink [&>svg]:h-3 [&>svg]:w-3">
      {icon}
      {children}
    </span>
  );
}

const stepperCls =
  "relative flex h-8.5 w-11 cursor-pointer items-center justify-center after:absolute after:-inset-y-[5px] after:inset-x-0 active:opacity-50 disabled:cursor-default disabled:text-muted/50 lg:h-7 lg:w-9";

/** Long text you type, borderless in its own group. */
function TextGroup({
  heading,
  footnote,
  unavailable = false,
  ...textarea
}: {
  heading: React.ReactNode;
  footnote?: React.ReactNode;
  /** Dims the box; for one that can't be edited, with a footnote saying why. */
  unavailable?: boolean;
} & Omit<React.ComponentProps<"textarea">, "className">) {
  const footnoteId = useId();
  return (
    <ListGroup heading={heading} footnote={footnote && <span id={footnoteId}>{footnote}</span>}>
      <div className="form-text">
        <textarea
          aria-describedby={footnote ? footnoteId : undefined}
          {...textarea}
          className={`form-area ${unavailable ? "cursor-default bg-[var(--fill-soft)] text-muted" : ""}`}
        />
      </div>
    </ListGroup>
  );
}

/**
 * The poster grows out of the card that was tapped, from outside the panel or
 * the sheet. Those scroll, so they would cut it off at their edge: let it
 * spill while it flies in, once per opening.
 */
function letPosterOut(cover: HTMLElement | null, flying: boolean) {
  const scroller = cover?.closest<HTMLElement>(".overflow-y-auto");
  const panel = cover?.closest<HTMLElement>('[role="dialog"]');
  if (!cover || !scroller || !panel) return;
  if (!flying) {
    for (const el of [scroller, panel])
      Object.assign(el.style, { overflow: "", clipPath: "", paddingRight: "", minHeight: "" });
    return;
  }
  if (cover.dataset.flown || scroller.scrollTop > 0) return;
  cover.dataset.flown = "true";
  // Long content would spill too, so then the bottom edge stays cut.
  const long = scroller.scrollHeight > scroller.clientHeight;
  // Keep the width a visible scrollbar takes, so nothing shifts.
  const bar = scroller.offsetWidth - scroller.clientWidth;
  Object.assign(scroller.style, { overflow: "visible", minHeight: "0", paddingRight: bar ? `${bar}px` : "" });
  Object.assign(panel.style, { overflow: "visible", clipPath: long ? "inset(-100vmax -100vmax 0)" : "" });
}

/** Details are re-fetched when unreleased, or last refreshed over 30 days ago. */
function isStale(item: BacklogItem): boolean {
  const currentYear = new Date().getFullYear();
  if (item.release_year == null || item.release_year > currentYear) return true;
  const last = item.meta?._refreshedAt
    ? Date.parse(item.meta._refreshedAt)
    : Date.parse(item.created_at);
  return Date.now() - last > 30 * 24 * 60 * 60 * 1000;
}

export function DetailModal({
  item,
  section,
  onClose,
  onUpdate,
  onRemove,
  onRefresh,
  coverLayoutId,
}: {
  item: BacklogItem | null;
  /** The opening card's cover layoutId, when it isn't the default
      `cover-<id>` (a page showing one title in several places gives each
      its own, so the cover grows out of the one that was tapped). */
  coverLayoutId?: string;
  section: Section;
  onClose: () => void;
  onUpdate: (
    id: string,
    patch: UpdatePatch,
  ) => Promise<{ error: string | null; fields?: Record<string, unknown> }>;
  onRemove: (id: string) => Promise<{ error: string | null }>;
  onRefresh?: (
    id: string,
    fresh: {
      coverUrl: string | null;
      year: number | null;
      genres: string[];
      meta: BacklogItem["meta"];
    },
  ) => void;
}) {
  const { session } = useAuth();
  const myId = session?.user?.id ?? null;

  // Keep the last item around so the close animation still has content.
  const [snapshot, setSnapshot] = useState<BacklogItem | null>(item);
  const [status, setStatus] = useState<ItemStatus>("backlog");
  const [rating, setRating] = useState<number | null>(null);
  const [review, setReview] = useState("");
  const [isPrivate, setIsPrivate] = useState(false);
  const [isFavorite, setIsFavorite] = useState(false);
  const [startedAt, setStartedAt] = useState("");
  const [episodes, setEpisodes] = useState("");
  const [hours, setHours] = useState("");
  const [liveService, setLiveService] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [notes, setNotes] = useState("");
  const [currentThoughts, setCurrentThoughts] = useState("");
  // Tagged with the title it was fetched for; anything else reads as none.
  const [alsoHaveFor, setAlsoHaveFor] = useState<{ key: string; rows: AlsoHave[] } | null>(
    null,
  );
  const [shareOpen, setShareOpen] = useState(false);
  // Which title the Log sheet is open for; tied to the id so it can't
  // reappear over a different title or after the sheet closes.
  const [logFor, setLogFor] = useState<string | null>(null);
  // The title whose note couldn't be loaded; its box stays locked.
  const [notesFailedFor, setNotesFailedFor] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [discardRequested, setDiscardRequested] = useState(false);
  const draftItem = useRef<BacklogItem | null>(null);

  const moreMenu = useMenu();
  const statusMenu = useMenu();
  const ratingRef = useRef<HTMLDivElement>(null);
  const bannerRef = useRef<HTMLDivElement>(null);
  const coverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!item) {
      draftItem.current = null;
      return;
    }
    // Source metadata can refresh while typing; only initialise a new editor.
    if (draftItem.current?.id !== item.id) {
      draftItem.current = item;
      setSaving(false);
      setSaveError(null);
      setDiscardRequested(false);
      setNotesFailedFor(null);
      setSnapshot(item);
      setStatus(item.status);
      setRating(item.rating);
      setReview(item.review ?? "");
      setIsPrivate(item.is_private);
      setIsFavorite(item.is_favorite);
      setStartedAt(item.started_at ?? "");
      setEpisodes(item.progress != null ? String(item.progress) : "");
      setHours(item.hours_played != null ? String(item.hours_played) : "");
      setLiveService(item.live_service);
      setPinned(item.pinned_at != null);
      setNotes(item.notes ?? "");
      setCurrentThoughts(item.current_thoughts ?? "");
    }
  }, [item]);

  // A title can arrive without its real note (a shelf that doesn't load them,
  // an old copy on this device, a failed load). Fetch it before the box can be
  // edited, so an empty box always means there is no note.
  const notesPendingFor = item && snapshot?.id === item.id && !snapshot.notes_loaded ? item.id : null;
  // Only once loading has failed: while it loads, the box looks as usual.
  const notesUnavailable = !!notesPendingFor && notesFailedFor === notesPendingFor;
  useEffect(() => {
    if (!notesPendingFor) return;
    let alive = true;
    loadMyNote(notesPendingFor)
      .then((saved) => {
        if (!alive) return;
        setNotesFailedFor(null);
        setNotes(saved ?? "");
        setSnapshot((prev) => (prev?.id === notesPendingFor ? { ...prev, notes: saved, notes_loaded: true } : prev));
      })
      .catch(() => alive && setNotesFailedFor(notesPendingFor));
    return () => {
      alive = false;
    };
  }, [notesPendingFor]);

  /**
   * One-tap changes (status, +1 episode, rating, favourite, pin…) save
   * straight away, like toggles in Settings; only typed fields wait for Save.
   * The snapshot absorbs the saved values so the dirty check stays honest
   * about whatever else is still being edited.
   */
  async function quick(patch: UpdatePatch) {
    if (!item || saving) return;
    if (patch.status !== undefined) setStatus(patch.status);
    if (patch.started_at !== undefined) setStartedAt(patch.started_at ?? "");
    if (patch.progress !== undefined)
      setEpisodes(patch.progress == null ? "" : String(patch.progress));
    if (patch.rating !== undefined) setRating(patch.rating);
    if (patch.is_favorite !== undefined) setIsFavorite(patch.is_favorite);
    if (patch.pinned_at !== undefined) setPinned(patch.pinned_at != null);
    if (patch.live_service !== undefined) setLiveService(patch.live_service);
    if (patch.is_private !== undefined) setIsPrivate(patch.is_private);
    setSaving(true);
    setSaveError(null);
    try {
      const result = await onUpdate(item.id, patch);
      if (result.error)
        setSaveError(
          "That change didn't save. Check your connection, then tap Save.",
        );
      else
        setSnapshot((prev) =>
          prev ? ({ ...prev, ...patch } as BacklogItem) : prev,
        );
    } catch {
      setSaveError(
        "That change didn't save. Check your connection, then tap Save.",
      );
    } finally {
      setSaving(false);
    }
  }

  // Moving out of the backlog for the first time defaults the start date to
  // today (still editable). We never overwrite a date that's already set.
  function chooseStatus(next: ItemStatus) {
    const patch: UpdatePatch = { status: next };
    if ((next === "in_progress" || next === "completed") && !startedAt) {
      patch.started_at = todayISODate();
    }
    void quick(patch);
  }

  /** Put every field back to what's saved. */
  function revert() {
    const o = snapshot;
    if (!o) return;
    setStatus(o.status);
    setRating(o.rating);
    setReview(o.review ?? "");
    setIsPrivate(o.is_private);
    setIsFavorite(o.is_favorite);
    setStartedAt(o.started_at ?? "");
    setEpisodes(o.progress != null ? String(o.progress) : "");
    setHours(o.hours_played != null ? String(o.hours_played) : "");
    setLiveService(o.live_service);
    setPinned(o.pinned_at != null);
    setNotes(o.notes ?? "");
    setCurrentThoughts(o.current_thoughts ?? "");
    setSaveError(null);
    setDiscardRequested(false);
  }

  // Silently refresh stale details from the source while the dialog is open,
  // so unreleased titles pick up covers, years and scores as they firm up.
  const refreshedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!item || !onRefresh || !isStale(item)) return;
    if (refreshedFor.current === item.id) return;
    refreshedFor.current = item.id;
    const url = `/api/refresh?type=${item.media_type}&id=${encodeURIComponent(item.external_id)}&title=${encodeURIComponent(item.title)}`;
    fetch(url)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.result) {
          onRefresh(item.id, {
            coverUrl: data.result.coverUrl ?? null,
            year: data.result.year ?? null,
            genres: data.result.genres ?? [],
            meta: data.result.meta ?? {},
          });
        }
      })
      .catch(() => {});
  }, [item, onRefresh]);

  // Which friends also have this title?
  const alsoHaveKey = item && myId ? `${item.media_type}:${item.external_id}` : null;
  const alsoHave =
    alsoHaveKey && alsoHaveFor?.key === alsoHaveKey ? alsoHaveFor.rows : [];
  useEffect(() => {
    if (!item || !myId) return;
    const key = `${item.media_type}:${item.external_id}`;
    let alive = true;
    fetchAlsoHave(item.media_type, item.external_id, myId)
      .then((rows) => alive && setAlsoHaveFor({ key, rows }))
      .catch(() => alive && setAlsoHaveFor({ key, rows: [] }));
    return () => {
      alive = false;
    };
  }, [item, myId]);

  const current = item ?? snapshot;

  const isEpisodic =
    section.mediaType === "series" || section.mediaType === "anime";
  const totalEpisodes =
    current?.meta?.episodes && current.meta.episodes > 0
      ? current.meta.episodes
      : null;
  const original = snapshot;
  const dirty =
    !!item &&
    !!original &&
    (status !== original.status ||
      rating !== original.rating ||
      review !== (original.review ?? "") ||
      notes !== (original.notes ?? "") ||
      currentThoughts !== (original.current_thoughts ?? "") ||
      isPrivate !== original.is_private ||
      isFavorite !== original.is_favorite ||
      startedAt !== (original.started_at ?? "") ||
      episodes !==
        (original.progress == null ? "" : String(original.progress)) ||
      hours !==
        (original.hours_played == null ? "" : String(original.hours_played)) ||
      liveService !== original.live_service ||
      pinned !== (original.pinned_at != null));

  useEffect(() => {
    if (!dirty) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function requestClose() {
    if (saving) return;
    if (dirty) setDiscardRequested(true);
    else onClose();
  }

  // A swipe-down with unsaved edits may happen far down the sheet — bring
  // the discard prompt, or what went wrong, into view.
  useEffect(() => {
    if (discardRequested || saveError)
      bannerRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [discardRequested, saveError]);

  async function handleSave() {
    if (!current || saving) return;
    const parsedEpisodes =
      episodes.trim() === "" ? null : Math.max(0, Math.floor(Number(episodes)));
    const parsedHours = hours.trim() === "" ? null : Math.max(0, Number(hours));
    if (
      isEpisodic &&
      episodes !== "" &&
      (!Number.isFinite(Number(episodes)) ||
        Number(episodes) < 0 ||
        !Number.isInteger(Number(episodes)) ||
        (totalEpisodes != null && Number(episodes) > totalEpisodes))
    ) {
      setSaveError(
        `Enter a whole episode number from 0${totalEpisodes != null ? ` to ${totalEpisodes}` : " upwards"}.`,
      );
      return;
    }
    if (
      section.mediaType === "game" &&
      hours !== "" &&
      (!Number.isFinite(Number(hours)) || Number(hours) < 0)
    ) {
      setSaveError("Enter a valid number of hours, zero or more.");
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      const draft: UpdatePatch = {
        status,
        rating,
        review,
        notes,
        is_private: isPrivate,
        is_favorite: isFavorite,
        started_at: startedAt || null,
        progress:
          isEpisodic && !Number.isNaN(parsedEpisodes ?? 0)
            ? parsedEpisodes
            : undefined,
        hours_played:
          section.mediaType === "game" && !Number.isNaN(parsedHours ?? 0)
            ? parsedHours
            : undefined,
        live_service: section.mediaType === "game" ? liveService : undefined,
        current_thoughts:
          section.mediaType === "game" ? currentThoughts : undefined,
        // Preserve the original pin time so re-saving doesn't bump it to the
        // front of "Up next" — only a fresh pin gets a new timestamp.
        pinned_at: pinned
          ? (current.pinned_at ?? new Date().toISOString())
          : null,
      };
      // Send only edited fields; saving progress must not rewrite an existing review or favourite.
      const patch = Object.fromEntries(
        Object.entries(draft).filter(([key, value]) => {
          if (value === undefined) return false;
          if (key === "notes")
            return !!original?.notes_loaded && notes !== (original.notes ?? "");
          const before = original?.[key as keyof BacklogItem];
          return typeof value === "string"
            ? value.trim() !== (before ?? "")
            : value !== before;
        }),
      ) as UpdatePatch;
      if (!Object.keys(patch).length) {
        onClose();
        return;
      }
      const result = await onUpdate(current.id, patch);
      if (result.error)
        setSaveError(
          "Your changes are still here. Check your connection and try saving again.",
        );
      else onClose();
    } catch {
      setSaveError(
        "Your changes are still here. Check your connection and try saving again.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function trackEpisodes(patch: UpdatePatch, progress: number) {
    if (!item || saving || dirty) return { error: "Save your other edits before logging episodes." };
    setSaving(true);
    try {
      const result = await onUpdate(item.id, patch);
      if (!result.error) {
        const saved = result.fields as Partial<BacklogItem> | undefined;
        const nextStatus = saved?.status ?? item.status;
        const nextStartedAt = saved && "started_at" in saved ? saved.started_at ?? null : item.started_at;
        const nextProgress = saved?.progress ?? progress;
        setEpisodes(String(nextProgress));
        setStatus(nextStatus);
        setStartedAt(nextStartedAt ?? "");
        setSnapshot((prev) => prev ? { ...prev, progress: nextProgress, status: nextStatus, started_at: nextStartedAt } : prev);
      }
      return result;
    } finally { setSaving(false); }
  }

  /** A Log sheet entry: saved through log_diary_entry, which can also move status, hours and rating. */
  async function logEntry(input: DiaryInput) {
    if (!item || saving) return { error: "Still saving. Try again in a moment." };
    if (dirty) return { error: "Save your other edits before logging." };
    setSaving(true);
    try {
      const result = await onUpdate(item.id, { log: input });
      if (!result.error) {
        const saved = (result.fields ?? {}) as Partial<BacklogItem>;
        const next: Partial<BacklogItem> = {};
        if (saved.status) { next.status = saved.status; setStatus(saved.status); }
        if ("started_at" in saved) { next.started_at = saved.started_at ?? null; setStartedAt(saved.started_at ?? ""); }
        if ("hours_played" in saved) { next.hours_played = saved.hours_played ?? null; setHours(saved.hours_played != null ? String(saved.hours_played) : ""); }
        if ("rating" in saved) { next.rating = saved.rating ?? null; setRating(saved.rating ?? null); }
        if ("completed_at" in saved) next.completed_at = saved.completed_at ?? null;
        setSnapshot((prev) => (prev ? { ...prev, ...next } : prev));
      }
      return result;
    } finally {
      setSaving(false);
    }
  }

  /** +1 records a dated watch; decreasing the counter corrects your current place. */
  function stepEpisodes(delta: number) {
    const next = Math.max(0, (Number(episodes) || 0) + delta);
    if (delta > 0 && current) {
      if (totalEpisodes != null && next > totalEpisodes) return;
      void trackEpisodes({ watch: { requestId: crypto.randomUUID(), watchedOn: todayISODate(), rewatch: false,
        episodes: nextWatchEpisodes(current.progress ?? 0, 1, null, totalEpisodes) } }, next)
        .then((result) => { if (result.error) setSaveError(result.error); })
        .catch(() => setSaveError("Couldn't log this episode. Try again."));
      return;
    }
    void quick({
      progress: totalEpisodes != null ? Math.min(next, totalEpisodes) : next,
    });
  }

  /** Parents remove with an Undo toast, so there's no confirmation here. */
  async function handleRemove() {
    if (!current) return;
    setSaving(true);
    try {
      const result = await onRemove(current.id);
      if (result.error)
        setSaveError("Couldn't remove this title. Please try again.");
      else onClose();
    } catch {
      setSaveError(
        "Couldn't remove this title. Check your connection and try again.",
      );
    } finally {
      setSaving(false);
    }
  }

  function scrollToRating() {
    ratingRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  const chips = itemChips(current);
  const verb = section.inProgressLabel;
  const episodeCount = Number(episodes) || 0;

  type PrimaryKind = "start" | "episode" | "complete" | "rate" | "recommend" | "log";
  const canLog = section.mediaType === "game" || section.mediaType === "movie";
  /** The one obvious next step for this title, like the TV app's Play/Resume. */
  const primary: { kind: PrimaryKind; label: string; detail?: string } =
    section.mediaType === "movie" && status !== "completed"
      ? { kind: "log", label: "Log Watch" }
      : status === "backlog"
      ? { kind: "start", label: `Start ${verb}` }
      : status === "on_hold" || status === "dropped"
        ? { kind: "start", label: `Resume ${verb}` }
        : status === "in_progress"
          ? isEpisodic &&
            !(totalEpisodes != null && episodeCount >= totalEpisodes)
            ? {
                kind: "episode",
                label: "+1 Episode",
                detail: `${episodeCount}${totalEpisodes != null ? ` of ${totalEpisodes}` : " watched"}`,
              }
            : liveService
              ? { kind: "log", label: "Log a session" }
              : { kind: "complete", label: "Mark Completed" }
          : rating == null
            ? { kind: "rate", label: "Rate It" }
            : { kind: "recommend", label: "Recommend to a Friend" };

  function openLog() {
    if (dirty) {
      setSaveError("Save or revert your edits before logging.");
      return;
    }
    if (item) setLogFor(item.id);
  }

  function runPrimary(kind: PrimaryKind) {
    if (kind === "start") chooseStatus("in_progress");
    else if (kind === "episode") stepEpisodes(1);
    else if (kind === "complete") chooseStatus("completed");
    else if (kind === "rate") scrollToRating();
    else if (kind === "log") openLog();
    else setShareOpen(true);
  }

  const statusText = (s: ItemStatus) =>
    liveService && s === "in_progress" ? "Live Service" : statusLabel(s, section);

  const badge = current ? releaseBadge(current) : null;

  /** The first group. `place` is where you are in a show, above the same rows. */
  const tracking = (place?: React.ReactNode) => (
    <ListGroup
      heading={<span className="max-[56.25rem]:sr-only">Tracking</span>}
      footnote={
        isEpisodic &&
        "Log new watches below. Editing Total watched corrects your place without changing watch history."
      }
    >
      {place}
      <div className="form-row">
        <span className="form-label">Status</span>
        <button
          type="button"
          aria-haspopup="menu"
          onClick={(e) => statusMenu.openFrom(e.currentTarget, "right")}
          className="-mr-2 flex min-h-11 cursor-pointer items-center gap-1 rounded-lg px-2 text-accent hover:bg-fill active:bg-fill-strong lg:min-h-8"
        >
          {statusText(status)}
          <ChevronUpDownIcon aria-hidden className="h-3.5 w-3.5" />
        </button>
      </div>
      {status !== "backlog" && (
        <label className="form-row">
          <span className="form-label">{section.startedLabel}</span>
          <input
            type="date"
            value={startedAt}
            max={todayISODate()}
            onChange={(e) => setStartedAt(e.target.value)}
            aria-label={section.startedLabel}
            className="value-field"
          />
        </label>
      )}
      {status !== "backlog" && isEpisodic && (
        <div className="form-row">
          <span className="form-label">Total watched</span>
          <span className="flex items-center gap-2 text-muted">
            <input
              type="number"
              inputMode="numeric"
              min={0}
              max={totalEpisodes ?? undefined}
              step={1}
              value={episodes}
              onChange={(e) => setEpisodes(e.target.value)}
              aria-label="Total episodes watched"
              placeholder="0"
              className={numberField}
            />
            {totalEpisodes != null && <span className="tabular-nums">of {totalEpisodes}</span>}
            <span className="ml-1 flex items-center rounded-seg bg-fill text-ink">
              <button
                type="button"
                disabled={saving || dirty}
                onClick={() => stepEpisodes(-1)}
                aria-label="One fewer episode watched"
                className={stepperCls}
              >
                <MinusIcon aria-hidden className="h-4 w-4" />
              </button>
              <span className="h-4 w-px bg-line-strong" />
              <button
                type="button"
                disabled={saving || dirty || (totalEpisodes != null && Number(episodes) >= totalEpisodes)}
                onClick={() => stepEpisodes(1)}
                aria-label="One more episode watched"
                className={stepperCls}
              >
                <PlusIcon aria-hidden className="h-4 w-4" />
              </button>
            </span>
          </span>
        </div>
      )}
      {status !== "backlog" && section.mediaType === "game" && (
        <div className="form-row">
          <span className="form-label">Hours Played</span>
          <span className="flex items-center gap-2 text-muted">
            <input
              type="number"
              inputMode="decimal"
              min={0}
              step="0.5"
              value={hours}
              onChange={(e) => setHours(e.target.value)}
              placeholder="0"
              aria-label="Hours played"
              className={numberField}
            />
            h
          </span>
        </div>
      )}
      {status === "completed" && (
        <div ref={ratingRef} className="form-row">
          <span className="form-label">Rating</span>
          <div className="flex items-center gap-3">
            {rating != null && (
              <button type="button" onClick={() => void quick({ rating: null })} className="btn-plain">
                Clear
              </button>
            )}
            <StarRating value={rating} onChange={(v) => void quick({ rating: v })} size={24} />
          </div>
        </div>
      )}
    </ListGroup>
  );

  /** What you wrote and what friends say: after the history, or the second column. */
  const words = current && (
    <>
      {section.mediaType === "game" && status === "in_progress" && (
        <TextGroup
          heading="Current Thoughts"
          footnote="Friends can see this, like a review, unless you hide this title."
          value={currentThoughts}
          onChange={(e) => setCurrentThoughts(e.target.value)}
          rows={3}
          placeholder={
            liveService
              ? "This one doesn't really end — what's your take right now?"
              : "Not finished yet, but what's the verdict so far?"
          }
          aria-label="Current thoughts"
        />
      )}
      {status === "completed" && (
        <TextGroup
          heading="Your Review"
          value={review}
          onChange={(e) => setReview(e.target.value)}
          rows={4}
          placeholder="What did you think?"
          aria-label="Your review"
        />
      )}
      <TextGroup
        heading={
          <>
            <EyeOffIcon aria-hidden className="h-3.5 w-3.5" />
            Private Notes
          </>
        }
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        rows={3}
        placeholder={notesUnavailable ? "Not available right now" : "Only you can see this."}
        aria-label="Private notes"
        readOnly={!snapshot?.notes_loaded}
        unavailable={notesUnavailable}
        footnote={
          notesUnavailable
            ? "Couldn't load your notes, so they can't be edited right now. Close this and open it again."
            : undefined
        }
      />

      {alsoHave.length > 0 && (
        <ListGroup heading={alsoHave.length === 1 ? "A friend also has this" : "Friends also have this"}>
          {alsoHave.map(({ profile, item: it }) => (
            <Link
              key={profile.id}
              href={`/friends/${profile.username}`}
              onClick={(event) => {
                if (dirty || saving) event.preventDefault();
                requestClose();
              }}
              className="list-row py-3 [--inset:4rem]"
            >
              <Avatar profile={profile} size={36} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{profile.display_name}</span>
                <span className="type-secondary flex flex-wrap items-center gap-x-2">
                  {statusLabelFor(it.status, it.media_type)}
                  {it.rating != null && <StarRating value={it.rating} size={12} />}
                </span>
                {(it.review || it.current_thoughts) && (
                  <span className="type-secondary mt-1 line-clamp-3 whitespace-pre-wrap text-body">
                    {it.review || it.current_thoughts}
                  </span>
                )}
              </span>
              <ChevronRightIcon aria-hidden className="-mr-1 h-4 w-4 shrink-0 text-muted/75" />
            </Link>
          ))}
        </ListGroup>
      )}

      {hasShareableTake(current) && myId && (
        <CommentThread itemId={current.id} ownerId={myId} onClose={onClose} />
      )}
    </>
  );

  const columns = (left: React.ReactNode, right: React.ReactNode) => (
    <div className="mt-4 grid items-start gap-6 min-[56.25rem]:mt-7 min-[56.25rem]:grid-cols-2">
      <div className="min-w-0 space-y-6">{left}</div>
      <div className="min-w-0 space-y-6">{right}</div>
    </div>
  );

  // Every control is off for the moment a save takes; the main buttons keep
  // their colour through it, or each +1 would flash grey.
  const steady = "disabled:opacity-100";

  return (
    <>
      <Modal open={Boolean(item)} onClose={requestClose} size="large" sheet>
        {current && (
          <>
            <SheetBar
              floating
              onClose={requestClose}
              trailing={
                <>
                  <button
                    type="button"
                    onClick={() => void quick({ is_favorite: !isFavorite })}
                    aria-pressed={isFavorite}
                    aria-label={isFavorite ? "Remove from favourites" : "Favourite"}
                    className="btn-round"
                  >
                    <HeartIcon aria-hidden fill={isFavorite ? "currentColor" : "none"} />
                  </button>
                  <button
                    type="button"
                    aria-label="More actions"
                    aria-haspopup="menu"
                    onClick={(e) => moreMenu.openFrom(e.currentTarget, "right")}
                    className="btn-round"
                  >
                    <EllipsisIcon aria-hidden />
                  </button>
                </>
              }
            />
            <fieldset disabled={saving} className="min-w-0 px-4 pb-6 pt-5 sm:px-7 sm:pb-7 sm:pt-16">
              <div ref={bannerRef} className="scroll-mt-16 space-y-4 not-empty:pb-6 not-empty:pt-12 sm:not-empty:pt-0">
                {discardRequested && (
                  <div role="alert" className="list-group">
                    <p className="list-row justify-center text-center font-semibold">Discard your unsaved changes?</p>
                    <button
                      type="button"
                      onClick={onClose}
                      className="form-action btn-destructive justify-center"
                    >
                      Discard Changes
                    </button>
                    <button
                      type="button"
                      onClick={() => setDiscardRequested(false)}
                      className="form-action justify-center font-semibold text-ink"
                    >
                      Keep Editing
                    </button>
                  </div>
                )}
                {saveError && <Notice kind="error">{saveError}</Notice>}
              </div>

              {/* Dragging the poster or the words (on phones) pulls the sheet down. */}
              <div className="sm:grid sm:grid-cols-[9rem_minmax(0,1fr)] sm:grid-rows-[1fr_auto] sm:gap-x-6">
                {/* On the narrowest phones the poster would meet the heart, so it starts below. */}
                <SheetDragArea className="relative z-[5] flex justify-center max-[23.4375rem]:mt-11 sm:row-span-2">
                  <motion.div
                    ref={coverRef}
                    layoutId={coverLayoutId ?? `cover-${current.id}`}
                    onLayoutAnimationStart={() => letPosterOut(coverRef.current, true)}
                    onLayoutAnimationComplete={() => letPosterOut(coverRef.current, false)}
                    className="relative aspect-[2/3] w-35 shrink-0 self-start overflow-hidden rounded-poster-lg bg-sheet shadow-hero sm:w-36 [&_img]:pointer-events-none"
                  >
                    <CoverImage src={current.cover_url} title={current.title} sizes="144px" />
                  </motion.div>
                </SheetDragArea>
                <SheetDragArea className="pt-4 text-center sm:self-end sm:pt-0 sm:text-left">
                  <h2 className="type-title text-ink [overflow-wrap:anywhere]">{current.title}</h2>
                  <p className="type-secondary mt-1 text-pretty">
                    {[
                      section.label === "Series" ? "Series" : section.singular.replace(/^./, (c) => c.toUpperCase()),
                      current.release_year,
                      current.genres.slice(0, 3).join(", "),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  {chips.length > 0 && <p className="type-secondary text-pretty">{chips.join(" · ")}</p>}
                  {(badge || isPrivate || pinned) && (
                    <div className="mt-2.5 flex flex-wrap justify-center gap-1.5 sm:justify-start">
                      {badge && <Tag>{badge.label}</Tag>}
                      {pinned && <Tag icon={<PinIcon aria-hidden />}>Up Next</Tag>}
                      {isPrivate && <Tag icon={<EyeOffIcon aria-hidden />}>Hidden from friends</Tag>}
                    </div>
                  )}
                </SheetDragArea>
                <div className="flex items-center gap-2 pt-4">
                  <button
                    type="button"
                    onClick={() => runPrimary(primary.kind)}
                    className={`btn btn-large min-w-0 flex-1 sm:max-w-65 ${steady} ${
                      dirty ? "" : "btn-prominent disabled:bg-accent-fill disabled:text-white"
                    }`}
                  >
                    {primary.label}
                    {primary.detail && <span className="font-normal tabular-nums">· {primary.detail}</span>}
                  </button>
                  {canLog && primary.kind !== "log" && (
                    <button
                      type="button"
                      onClick={openLog}
                      aria-label={section.mediaType === "game" ? "Log a session" : "Log a watch"}
                      title={section.mediaType === "game" ? "Log a session" : "Log a watch"}
                      className={`btn-round h-12.5 w-12.5 lg:h-10 lg:w-10 ${steady}`}
                    >
                      <CalendarPlusIcon aria-hidden />
                    </button>
                  )}
                </div>
              </div>

              {isEpisodic ? (
                <section aria-label="Episode tracking">
                  <EpisodeTracker key={current.id} item={current} disabled={saving || dirty} onTrack={trackEpisodes}>
                    {({ place, form, history }) =>
                      columns(
                        <>
                          {tracking(place)}
                          {form}
                        </>,
                        <>
                          {history}
                          <EpisodeRatings key={`ratings-${current.id}`} item={current} />
                          {words}
                        </>,
                      )
                    }
                  </EpisodeTracker>
                </section>
              ) : (
                columns(tracking(), words)
              )}
            </fieldset>

            {/* Only typed edits wait for Save — the bar appears when there are some. */}
            <AnimatePresence initial={false}>
              {dirty && (
                <motion.div
                  key="save-bar"
                  initial={{ y: 16, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  exit={{ y: 16, opacity: 0 }}
                  transition={{ type: "spring", duration: 0.35, bounce: 0 }}
                  className="sticky bottom-0 z-10 flex items-center gap-5 bg-[var(--glass-bar)] px-4 py-3 shadow-[0_-0.5px_0_var(--separator)] [backdrop-filter:var(--glass-blur)] sm:px-7"
                >
                  <span aria-live="polite" className="type-footnote flex-1">
                    {saving ? "Saving…" : "Unsaved changes"}
                  </span>
                  <button type="button" onClick={revert} disabled={saving} className="btn-plain">
                    Revert
                  </button>
                  <button type="button" onClick={handleSave} disabled={saving} className="btn btn-prominent">
                    {saving ? "Saving…" : "Save"}
                  </button>
                </motion.div>
              )}
            </AnimatePresence>

            <PopoverMenu
              anchor={moreMenu.anchor}
              onClose={moreMenu.close}
              label="More actions"
              sections={[
                [
                  {
                    label: pinned ? "Unpin from Up Next" : "Pin to Up Next",
                    icon: <PinIcon className="h-[18px] w-[18px]" />,
                    onSelect: () =>
                      void quick({
                        pinned_at: pinned
                          ? null
                          : (current.pinned_at ?? new Date().toISOString()),
                      }),
                  },
                  {
                    label: "Recommend to a Friend",
                    icon: <SendIcon className="h-[18px] w-[18px]" />,
                    onSelect: () => setShareOpen(true),
                  },
                ],
                [
                  ...(section.mediaType === "game"
                    ? [
                        {
                          label: "Live Service Game",
                          checked: liveService,
                          icon: <InfinityIcon className="h-[18px] w-[18px]" />,
                          onSelect: () => void quick({ live_service: !liveService }),
                        },
                      ]
                    : []),
                  {
                    label: "Hide from Friends",
                    checked: isPrivate,
                    icon: <EyeOffIcon className="h-[18px] w-[18px]" />,
                    onSelect: () => void quick({ is_private: !isPrivate }),
                  },
                ],
                [
                  {
                    label: "Remove from Library",
                    icon: <TrashIcon className="h-[18px] w-[18px]" />,
                    destructive: true,
                    onSelect: handleRemove,
                  },
                ],
              ]}
            />

            <PopoverMenu
              anchor={statusMenu.anchor}
              onClose={statusMenu.close}
              label="Status"
              sections={[
                STATUS_ORDER.map((s) => ({
                  label: statusLabel(s, section),
                  checked: status === s,
                  onSelect: () => chooseStatus(s),
                })),
              ]}
            />
          </>
        )}
      </Modal>
      <ShareToFriendModal
        item={shareOpen ? current : null}
        onClose={() => setShareOpen(false)}
      />
      {item && logFor === item.id && (
        <LogSheet key={item.id} item={item} onClose={() => setLogFor(null)} onLog={logEntry} />
      )}
    </>
  );
}
