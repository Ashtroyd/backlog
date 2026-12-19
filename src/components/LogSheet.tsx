"use client";

import { useState } from "react";
import type { BacklogItem } from "@/lib/types";
import type { DiaryInput } from "@/lib/diary";
import { formatMinutes } from "@/lib/diary";
import { todayISODate } from "@/lib/format";
import { Modal } from "./Modal";
import { StarRating } from "./StarRating";
import { XIcon } from "./icons";
import { Switch } from "./EditUpNextSheet";

const QUICK_MINUTES = [30, 60, 90, 120, 180];

/**
 * One sheet for "I did this, on this day": a film watched or rewatched, or a
 * game session (with time played, and whether it was the finish). Rating and
 * note are optional. Series and anime log episodes in the episode tracker.
 */
export function LogSheet({
  item,
  onClose,
  onLog,
}: {
  item: BacklogItem;
  onClose: () => void;
  onLog: (input: DiaryInput) => Promise<{ error: string | null }>;
}) {
  const isGame = item.media_type === "game";
  const today = todayISODate();
  const seenBefore = item.status === "completed";
  const [loggedOn, setLoggedOn] = useState(today);
  const [minutes, setMinutes] = useState<number | null>(isGame ? 60 : null);
  const [customMinutes, setCustomMinutes] = useState("");
  const [rewatch, setRewatch] = useState(seenBefore);
  const [finished, setFinished] = useState(false);
  const [rating, setRating] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // One id per sheet, so a retry after a dropped response can't log twice.
  const [requestId] = useState(() => crypto.randomUUID());

  const custom = customMinutes.trim() ? Math.round(Number(customMinutes)) : null;
  const effectiveMinutes = isGame ? (customMinutes.trim() ? custom : minutes) : null;
  const minutesInvalid =
    isGame && customMinutes.trim() !== "" && (!Number.isFinite(custom) || custom! < 1 || custom! > 1440);
  const dateInvalid = !loggedOn || loggedOn > today;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving || minutesInvalid || dateInvalid) return;
    setSaving(true);
    setError(null);
    try {
      const result = await onLog({
        requestId,
        loggedOn,
        minutes: effectiveMinutes,
        rating,
        note: note.trim() ? note.trim() : null,
        rewatch,
        // A first watch of a film is the finish; a game says so explicitly.
        finished: isGame ? finished : !rewatch,
      });
      if (result.error) setError("That log didn't save. Check your connection and try again.");
      else onClose();
    } catch {
      setError("That log didn't save. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  const heading = isGame ? "Log a session" : rewatch ? "Log a rewatch" : "Log a watch";

  return (
    <Modal open onClose={() => { if (!saving) onClose(); }} sheet>
      <form onSubmit={submit} className="px-5 py-6 sm:px-7">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-2xl font-bold text-ink">{heading}</h2>
            <p className="mt-1 truncate text-subhead text-muted">{item.title}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Close log"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-ivory disabled:opacity-50"
          >
            <XIcon className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 divide-y divide-line overflow-hidden rounded-xl bg-ivory">
          <label className="flex min-h-12 items-center justify-between gap-3 px-4">
            <span className="text-subhead text-ink">Date</span>
            <input
              type="date"
              value={loggedOn}
              max={today}
              required
              onChange={(e) => setLoggedOn(e.target.value)}
              className="min-h-9 rounded-lg bg-surface px-2 text-subhead text-ink"
            />
          </label>

          {isGame ? (
            <fieldset className="px-4 py-3">
              <legend className="sr-only">Time played</legend>
              <p className="text-subhead text-ink" aria-hidden>Time played</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {QUICK_MINUTES.map((m) => {
                  const on = !customMinutes.trim() && minutes === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      aria-pressed={on}
                      onClick={() => { setCustomMinutes(""); setMinutes(on ? null : m); }}
                      className={`min-h-9 rounded-full px-3 text-footnote font-medium transition-colors ${
                        on ? "bg-ink text-paper" : "bg-surface text-body hover:bg-line"
                      }`}
                    >
                      {formatMinutes(m)}
                    </button>
                  );
                })}
                <label className="flex min-h-9 items-center gap-1 rounded-full bg-surface pl-3 pr-2 text-footnote text-body">
                  <input
                    inputMode="numeric"
                    value={customMinutes}
                    onChange={(e) => setCustomMinutes(e.target.value.replace(/[^\d]/g, ""))}
                    placeholder="Other"
                    aria-label="Minutes played"
                    aria-invalid={minutesInvalid}
                    className="w-12 bg-transparent text-center tabular-nums text-ink outline-none placeholder:text-muted"
                  />
                  min
                </label>
              </div>
              {minutesInvalid && <p className="mt-2 text-footnote text-danger">Enter between 1 and 1,440 minutes.</p>}
            </fieldset>
          ) : null}

          {(isGame || seenBefore) && (
            <div className="flex min-h-12 items-center justify-between gap-3 px-4 py-1.5">
              <span className="text-subhead text-ink" aria-hidden>{isGame ? "Replay" : "Seen it before"}</span>
              <Switch checked={rewatch} onChange={setRewatch} label={isGame ? "Replay" : "Seen it before"} />
            </div>
          )}

          {isGame && !rewatch && item.status !== "completed" && (
            <div className="flex min-h-12 items-center justify-between gap-3 px-4 py-1.5">
              <span className="text-subhead text-ink" aria-hidden>Finished it</span>
              <Switch checked={finished} onChange={setFinished} label="Finished it" />
            </div>
          )}

          <div className="flex min-h-12 items-center justify-between gap-3 px-4 py-1">
            <span className="text-subhead text-ink">Rating</span>
            <div className="flex items-center gap-3">
              {rating != null && (
                <button type="button" onClick={() => setRating(null)} className="min-h-11 text-subhead text-accent">
                  Clear
                </button>
              )}
              <StarRating value={rating} onChange={setRating} size={24} label="Rating for this log" />
            </div>
          </div>

          <label className="block px-4 py-3">
            <span className="text-subhead text-ink">Note</span>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={2000}
              rows={3}
              placeholder={isGame ? "Where you got to, what stood out…" : "A line about this watch…"}
              className="mt-2 block w-full resize-none rounded-lg bg-surface px-3 py-2 text-subhead text-ink outline-none placeholder:text-muted focus-visible:ring-2 focus-visible:ring-accent/30"
            />
          </label>
        </div>

        <p className="mt-3 text-footnote text-muted">
          {rating != null
            ? "The rating also becomes this title's current rating."
            : "Only you can see your diary."}
        </p>

        {error && <p role="alert" className="mt-3 text-footnote text-danger">{error}</p>}

        <button
          type="submit"
          disabled={saving || minutesInvalid || dateInvalid}
          className="mt-5 min-h-12 w-full rounded-xl bg-accent-fill text-subhead font-semibold text-white transition-colors hover:bg-accent-fill-hover disabled:opacity-50"
        >
          {saving ? "Saving…" : "Log It"}
        </button>
      </form>
    </Modal>
  );
}
