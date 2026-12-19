"use client";

import { useState } from "react";
import { Reorder, useDragControls } from "motion/react";
import { Modal } from "./Modal";
import { ChevronDownIcon, ChevronUpIcon, GripIcon } from "./icons";

/** iOS-style switch. */
export function Switch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative h-[31px] w-[51px] shrink-0 rounded-full transition-colors duration-200 ${
        checked ? "bg-[#34c759]" : "bg-line-strong"
      }`}
    >
      <span
        className={`absolute top-[2px] h-[27px] w-[27px] rounded-full bg-white shadow-[0_3px_8px_rgba(0,0,0,0.15),0_1px_1px_rgba(0,0,0,0.16)] transition-[left] duration-200 ${
          checked ? "left-[22px]" : "left-[2px]"
        }`}
      />
    </button>
  );
}

function Row<K extends string>({
  value,
  label,
  shown,
  onToggle,
  onMove,
  isFirst,
  isLast,
}: {
  value: K;
  label: string;
  shown: boolean;
  onToggle: (v: boolean) => void;
  onMove: (dir: -1 | 1) => void;
  isFirst: boolean;
  isLast: boolean;
}) {
  const controls = useDragControls();
  return (
    <Reorder.Item
      value={value}
      dragListener={false}
      dragControls={controls}
      className="flex min-h-12 items-center gap-3 bg-ivory/70 px-4"
    >
      <span className={`flex-1 text-subhead ${shown ? "text-ink" : "text-muted"}`}>
        {label}
      </span>
      <Switch checked={shown} onChange={onToggle} label={`Show ${label}`} />
      {/* Tap alternative to dragging (WCAG 2.5.7). aria-disabled rather than
          disabled, so focus stays put when a shelf reaches either end. */}
      <div className="flex">
        <button
          type="button"
          aria-label={`Move ${label} up`}
          aria-disabled={isFirst}
          onClick={() => !isFirst && onMove(-1)}
          className="flex h-11 w-8 items-center justify-center rounded-lg text-muted hover:text-ink aria-disabled:opacity-30 aria-disabled:hover:text-muted"
        >
          <ChevronUpIcon className="h-4 w-4" />
        </button>
        <button
          type="button"
          aria-label={`Move ${label} down`}
          aria-disabled={isLast}
          onClick={() => !isLast && onMove(1)}
          className="flex h-11 w-8 items-center justify-center rounded-lg text-muted hover:text-ink aria-disabled:opacity-30 aria-disabled:hover:text-muted"
        >
          <ChevronDownIcon className="h-4 w-4" />
        </button>
      </div>
      <span
        aria-hidden="true"
        onPointerDown={(e) => controls.start(e)}
        style={{ touchAction: "none" }}
        className="-mr-2 flex h-11 w-9 cursor-grab items-center justify-center text-muted active:cursor-grabbing"
      >
        <GripIcon className="h-5 w-5" />
      </span>
    </Reorder.Item>
  );
}

/**
 * Arrange Up Next, like editing the Safari start page: drag ≡ (or tap the
 * arrows) to reorder,
 * switch shelves on or off, then Done. Replaces the always-visible grip
 * handles that used to sit on every shelf title.
 */
export function EditUpNextSheet<K extends string>({
  open,
  order,
  hidden,
  labels,
  onClose,
  onSave,
}: {
  open: boolean;
  order: K[];
  hidden: Set<K>;
  labels: Record<K, string>;
  onClose: () => void;
  onSave: (order: K[], hidden: Set<K>) => void;
}) {
  // Each edit starts from the saved layout: the parent re-keys this sheet
  // every time it opens, so these initialisers run fresh.
  const [draftOrder, setDraftOrder] = useState(order);
  const [draftHidden, setDraftHidden] = useState(() => new Set(hidden));

  const [announcement, setAnnouncement] = useState("");

  function move(key: K, dir: -1 | 1) {
    setDraftOrder((prev) => {
      const from = prev.indexOf(key);
      const to = from + dir;
      if (from < 0 || to < 0 || to >= prev.length) return prev;
      const next = [...prev];
      [next[from], next[to]] = [next[to], next[from]];
      return next;
    });
    const from = draftOrder.indexOf(key);
    const to = Math.min(Math.max(from + dir, 0), draftOrder.length - 1);
    setAnnouncement(`${labels[key]} moved to position ${to + 1} of ${draftOrder.length}`);
  }

  function toggle(key: K, shown: boolean) {
    setDraftHidden((prev) => {
      const next = new Set(prev);
      if (shown) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  return (
    <Modal open={open} onClose={onClose} sheet>
      <div className="flex items-center justify-between px-4 pb-2 pt-6 sm:px-6">
        <button
          type="button"
          onClick={onClose}
          className="-ml-2 min-h-11 rounded-lg px-2 text-subhead text-accent"
        >
          Cancel
        </button>
        <h2 className="text-subhead font-semibold text-ink">Edit Up Next</h2>
        <button
          type="button"
          onClick={() => {
            onSave(draftOrder, draftHidden);
            onClose();
          }}
          className="-mr-2 min-h-11 rounded-lg px-2 text-subhead font-semibold text-accent"
        >
          Done
        </button>
      </div>
      <div className="px-4 pb-6 sm:px-6">
        <p className="mb-2 mt-3 px-4 text-footnote text-muted">
          Drag or use the arrows to reorder. Switch off anything you don&apos;t
          need.
        </p>
        <Reorder.Group
          axis="y"
          values={draftOrder}
          onReorder={setDraftOrder}
          className="divide-y divide-line overflow-hidden rounded-xl"
        >
          {draftOrder.map((key, i) => (
            <Row
              key={key}
              value={key}
              label={labels[key]}
              shown={!draftHidden.has(key)}
              onToggle={(v) => toggle(key, v)}
              onMove={(dir) => move(key, dir)}
              isFirst={i === 0}
              isLast={i === draftOrder.length - 1}
            />
          ))}
        </Reorder.Group>
        <p aria-live="polite" className="sr-only">
          {announcement}
        </p>
        <p className="mt-2 px-4 text-footnote text-muted">
          Shelves with nothing in them stay out of the way until they do.
        </p>
      </div>
    </Modal>
  );
}
