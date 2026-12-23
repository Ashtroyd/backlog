"use client";

import { useEffect, useRef, useState } from "react";
import { RATING_STEPS, ratingForKey } from "@/lib/quick-edit";
import { StarIcon, StarOutlineIcon } from "./icons";

function ratingLabel(v: number): string {
  return `${v} star${v === 1 ? "" : "s"}`;
}

/**
 * 5-star rating with half-star steps. Read-only unless `onChange` is given.
 *
 * Interactive, it behaves like a radio group of ten half-star steps: tap or
 * drag across the stars to set a value, tap the current value again to clear
 * it, or use the arrow keys (Home/End for the ends, Delete to clear). The
 * whole row is one touch target, so the half-star steps don't each need to
 * be finger-sized.
 */
export function StarRating({
  value,
  onChange,
  size = 22,
  label = "Rating",
}: {
  value: number | null;
  onChange?: (v: number | null) => void;
  size?: number;
  label?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const drag = useRef<{ start: number; moved: boolean } | null>(null);
  const radios = useRef<(HTMLButtonElement | null)[]>([]);
  // The step a key press moved to. Hosts like the detail sheet disable their
  // controls while a change saves, which drops focus; this puts it back once
  // the radio can take it again.
  const pendingFocus = useRef<number | null>(null);
  useEffect(() => {
    const v = pendingFocus.current;
    if (v == null) return;
    const el = radios.current[RATING_STEPS.indexOf(v)];
    if (el && !el.matches(":disabled")) {
      // Only if focus fell to the page; never pull it back from elsewhere.
      if (!document.activeElement || document.activeElement === document.body) el.focus();
      pendingFocus.current = null;
    }
  });
  // Arrow keys show each step at once but save once they settle, so holding
  // an arrow doesn't fire a save per half-star (and none get dropped while
  // the host is busy saving the last one).
  const [keyed, setKeyed] = useState<number | null>(null);
  const keyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flushKeyed = useRef<(() => void) | null>(null);
  useEffect(() => () => flushKeyed.current?.(), []);
  const current = keyed ?? value;
  const shown = hover ?? current ?? 0;

  const stars = [1, 2, 3, 4, 5].map((n) => {
    const filled = shown >= n ? "100%" : shown >= n - 0.5 ? "50%" : "0%";
    // The empty star shows only past the filled part, or it edges it in grey.
    const empty = {
      className: `transition-[clip-path] duration-150 ${onChange ? "text-label-2" : "text-star-empty"}`,
      style: { width: size, height: size, clipPath: `inset(0 0 0 ${filled})` },
    };
    return (
      <div key={n} className="relative shrink-0" style={{ width: size, height: size }}>
        {onChange ? <StarOutlineIcon {...empty} /> : <StarIcon {...empty} />}
        <div
          className="absolute inset-y-0 left-0 overflow-hidden transition-[width] duration-150"
          style={{ width: filled }}
        >
          <StarIcon className="text-star" style={{ width: size, height: size }} />
        </div>
      </div>
    );
  });

  if (!onChange) {
    return (
      <div
        role="img"
        aria-label={value == null ? "Not rated" : `Rated ${value} out of 5`}
        className="flex items-center gap-0.5"
      >
        {stars}
      </div>
    );
  }

  const set = onChange;

  /** The half-star step under a pointer, from its position across the row. */
  function stepAt(clientX: number, row: HTMLElement): number {
    const r = row.getBoundingClientRect();
    const frac = (clientX - r.left) / r.width;
    return Math.min(5, Math.max(0.5, Math.ceil(frac * 10) / 2));
  }

  function focusStep(v: number) {
    pendingFocus.current = v;
    radios.current[RATING_STEPS.indexOf(v)]?.focus();
  }

  function cancelKeyed() {
    if (keyTimer.current) clearTimeout(keyTimer.current);
    keyTimer.current = null;
    flushKeyed.current = null;
  }

  function keyTo(v: number) {
    cancelKeyed();
    setKeyed(v);
    const commit = () => {
      cancelKeyed();
      setKeyed(null);
      const hadFocus = radios.current.some((el) => el && el === document.activeElement);
      if (v !== value) set(v);
      if (hadFocus) focusStep(v);
    };
    flushKeyed.current = commit;
    keyTimer.current = setTimeout(commit, 500);
  }

  const tabStop = current != null && RATING_STEPS.includes(current) ? current : RATING_STEPS[0];

  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="relative -my-2 flex cursor-pointer touch-pan-y select-none items-center gap-0.5 py-2"
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        cancelKeyed();
        setKeyed(null);
        const v = stepAt(e.clientX, e.currentTarget);
        drag.current = { start: v, moved: false };
        e.currentTarget.setPointerCapture?.(e.pointerId);
        setHover(v);
      }}
      onPointerMove={(e) => {
        const v = stepAt(e.clientX, e.currentTarget);
        if (drag.current) {
          if (v !== drag.current.start) drag.current.moved = true;
          setHover(v);
        } else if (e.pointerType === "mouse") {
          setHover(v);
        }
      }}
      onPointerUp={(e) => {
        const d = drag.current;
        drag.current = null;
        if (!d) return;
        const v = stepAt(e.clientX, e.currentTarget);
        setHover(e.pointerType === "mouse" ? v : null);
        // A drag lands where it ends; a plain tap on the current value clears.
        set(!d.moved && v === value ? null : v);
      }}
      onPointerCancel={() => {
        drag.current = null;
        setHover(null);
      }}
      onPointerLeave={() => {
        if (!drag.current) setHover(null);
      }}
      onKeyDown={(e) => {
        if (e.key === "Delete" || e.key === "Backspace") {
          e.preventDefault();
          cancelKeyed();
          setKeyed(null);
          set(null);
          return;
        }
        if (e.key === "Enter" || e.key === " ") {
          // Settle a pending arrow change now; otherwise the radio's own
          // click (detail 0) toggles it.
          if (flushKeyed.current) {
            e.preventDefault();
            flushKeyed.current();
          }
          return;
        }
        const next = ratingForKey(current, e.key);
        if (next === undefined) return;
        e.preventDefault();
        keyTo(next);
        radios.current[RATING_STEPS.indexOf(next)]?.focus();
      }}
    >
      {stars}
      {/* Ten radios laid over the halves, for keyboard and screen readers.
          Pointer presses bubble up to the row's handlers above, so a click
          that came from a pointer (detail > 0) is ignored here. */}
      <div className="absolute inset-0 flex gap-0.5">
        {[1, 2, 3, 4, 5].map((n) => (
          <div key={n} className="flex shrink-0" style={{ width: size }}>
            {[n - 0.5, n].map((v) => (
              <button
                key={v}
                ref={(el) => {
                  radios.current[RATING_STEPS.indexOf(v)] = el;
                }}
                type="button"
                role="radio"
                aria-checked={current === v}
                aria-label={ratingLabel(v)}
                tabIndex={v === tabStop ? 0 : -1}
                onClick={(e) => {
                  if (e.detail === 0) set(v === value ? null : v);
                }}
                className="h-full w-1/2 rounded-sm focus-visible:outline-2 focus-visible:outline-accent"
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
