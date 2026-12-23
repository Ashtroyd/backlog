"use client";

import { useState } from "react";
import type { BacklogItem } from "@/lib/types";
import type { DiaryInput } from "@/lib/diary";
import { formatMinutes } from "@/lib/diary";
import { todayISODate } from "@/lib/format";
import { Modal } from "./Modal";
import { StarRating } from "./StarRating";
import { Segmented } from "./ui/Controls";
import { ListGroup } from "./ui/List";
import { SheetBar } from "./ui/SheetBar";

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
      <SheetBar title={heading} onClose={onClose} closeLabel="Close log" closeDisabled={saving} />
      <form onSubmit={submit} className="px-4 pb-6 lg:px-6">
        <p className="type-footnote truncate px-4 pb-4 text-center">{item.title}</p>

        <ListGroup>
          <label className="form-row">
            <span className="form-label">Date</span>
            <input
              type="date"
              value={loggedOn}
              max={today}
              required
              onChange={(e) => setLoggedOn(e.target.value)}
              className="value-field"
            />
          </label>

          {isGame && (
            <div className="form-row block py-3">
              <p aria-hidden>Time played</p>
              <Segmented
                role="pressed"
                label="Time played"
                options={QUICK_MINUTES.map((m) => ({ value: String(m), label: formatMinutes(m) }))}
                value={customMinutes.trim() ? "" : String(minutes ?? "")}
                onChange={(v) => {
                  const same = !customMinutes.trim() && minutes === Number(v);
                  setCustomMinutes("");
                  setMinutes(same ? null : Number(v));
                }}
                className="mt-2.5 max-[389px]:grid-flow-row max-[389px]:grid-cols-3 [&_.seg-item]:px-0.5 [&_.seg-item]:text-xs"
              />
            </div>
          )}
          {isGame && (
            <label className="form-row">
              <span className="form-label">Other</span>
              <span className="flex items-center gap-2 text-muted">
                <input
                  inputMode="numeric"
                  value={customMinutes}
                  onChange={(e) => setCustomMinutes(e.target.value.replace(/[^\d]/g, ""))}
                  placeholder="–"
                  aria-label="Minutes played"
                  aria-invalid={minutesInvalid}
                  aria-describedby={minutesInvalid ? "log-minutes-error" : undefined}
                  className="value-field"
                />
                min
              </span>
            </label>
          )}

          {(isGame || seenBefore) && (
            <label className="form-row">
              <span className="form-label">{isGame ? "Replay" : "Seen it before"}</span>
              <input type="checkbox" role="switch" className="switch" checked={rewatch} onChange={(e) => setRewatch(e.target.checked)} />
            </label>
          )}

          {isGame && !rewatch && item.status !== "completed" && (
            <label className="form-row">
              <span className="form-label">Finished it</span>
              <input type="checkbox" role="switch" className="switch" checked={finished} onChange={(e) => setFinished(e.target.checked)} />
            </label>
          )}

          <div className="form-row">
            <span className="form-label">Rating</span>
            <div className="flex items-center gap-3">
              {rating != null && (
                <button type="button" onClick={() => setRating(null)} className="btn-plain">Clear</button>
              )}
              <StarRating value={rating} onChange={setRating} size={24} label="Rating for this log" />
            </div>
          </div>

          <label className="form-text block">
            <span className="block px-4 pt-3.5 text-ink">Note</span>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={2000}
              rows={3}
              placeholder={isGame ? "Where you got to, what stood out…" : "A line about this watch…"}
              className="form-area pt-1.5"
            />
          </label>
        </ListGroup>

        {minutesInvalid && <p id="log-minutes-error" role="alert" className="form-foot text-danger">Enter between 1 and 1,440 minutes.</p>}
        <p className="form-foot">
          {rating != null
            ? "The rating also becomes this title's current rating."
            : "Only you can see your diary."}
        </p>
        {error && <p role="alert" className="form-foot text-danger">{error}</p>}

        <button type="submit" disabled={saving || minutesInvalid || dateInvalid} className="btn btn-prominent btn-large mt-6 w-full">
          {saving ? "Saving…" : "Log It"}
        </button>
      </form>
    </Modal>
  );
}
