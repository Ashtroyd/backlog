"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { useIsClient } from "@/lib/use-is-client";
import { CheckIcon } from "./icons";

export type MenuItem = {
  label: string;
  icon?: React.ReactNode;
  onSelect: () => void;
  /** Shows a checkmark — the current choice in a pull-down. */
  checked?: boolean;
  destructive?: boolean;
  disabled?: boolean;
};

/** Items grouped into sections, drawn with a separator between each. */
export type MenuSections = MenuItem[][];

/** `y` is where the menu hangs from; `flipY` is where it sits above instead
    (the anchor's top edge) when there's no room below. */
type Anchor = {
  x: number;
  y: number;
  flipY: number;
  align: "left" | "right";
  below: number;
  /** The button a pull-down hangs from, so a scroll that leaves it in place
      (e.g. one the browser reports a frame after the click) keeps it open. */
  el?: HTMLElement;
};

/**
 * Where a menu opens and whether it is. `openAt` is for context menus (at the
 * pointer); `openFrom` hangs it off a button, like an iOS pull-down.
 */
export function useMenu() {
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const openAt = useCallback((x: number, y: number) => {
    setAnchor({ x, y, flipY: y, align: "left", below: 0 });
  }, []);
  const openFrom = useCallback(
    (el: HTMLElement, align: "left" | "right" = "right") => {
      const r = el.getBoundingClientRect();
      setAnchor({
        x: align === "right" ? r.right : r.left,
        y: r.bottom,
        flipY: r.top,
        align,
        below: 6,
        el,
      });
    },
    [],
  );
  const close = useCallback(() => setAnchor(null), []);
  return { anchor, open: anchor != null, openAt, openFrom, close };
}

const MARGIN = 8;

/**
 * Apple-style menu: a rounded, blurred panel of rows with leading icons,
 * separators between groups, checkmarks for the current choice, and red
 * destructive actions last. Portalled to <body> so no card or dialog clips
 * it; clamped inside the viewport; arrow keys, Home/End and Esc work.
 */
export function PopoverMenu({
  anchor,
  onClose,
  sections,
  label,
  dim = false,
}: {
  anchor: Anchor | null;
  onClose: () => void;
  sections: MenuSections;
  label: string;
  /** Dim the page behind — for touch long-press, as iOS does. */
  dim?: boolean;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const mounted = useIsClient();

  // Measure after render, then clamp so the whole menu stays on screen.
  useLayoutEffect(() => {
    if (!anchor || !panelRef.current) {
      setPos(null);
      return;
    }
    // Its laid-out size: the panel is still scaled down as it opens.
    const { offsetWidth: width, offsetHeight: height } = panelRef.current;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left = anchor.align === "right" ? anchor.x - width : anchor.x;
    let top = anchor.y + anchor.below;
    if (top + height > vh - MARGIN) {
      const above = anchor.flipY - height - anchor.below;
      // Flip above if it fits there; if neither side fits, take the roomier
      // one and let the clamp below pull it on screen.
      if (above >= MARGIN || anchor.flipY > vh - anchor.y) top = above;
    }
    left = Math.min(Math.max(MARGIN, left), vw - width - MARGIN);
    top = Math.min(Math.max(MARGIN, top), vh - height - MARGIN);
    setPos({ left, top });
  }, [anchor]);

  // Focus the first item on open; close on Esc, scroll or resize.
  useEffect(() => {
    if (!anchor) return;
    const previous = document.activeElement as HTMLElement | null;
    const t = requestAnimationFrame(() =>
      panelRef.current
        ?.querySelector<HTMLElement>('[role^="menuitem"]:not([disabled])')
        ?.focus({ preventScroll: true }),
    );
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    const onDismiss = () => onClose();
    // Scrolling closes the menu only once its button has actually moved.
    // Browsers deliver scroll events on the next frame, so the scroll that
    // brought the button into view can arrive after the click opened the
    // menu; closing on that would shut the menu the moment it appears.
    const onScroll = () => {
      const el = anchor.el;
      if (el?.isConnected) {
        const r = el.getBoundingClientRect();
        const x = anchor.align === "right" ? r.right : r.left;
        if (Math.abs(r.bottom - anchor.y) < 1 && Math.abs(x - anchor.x) < 1) return;
      }
      onClose();
    };
    document.addEventListener("keydown", onKey, true);
    window.addEventListener("resize", onDismiss);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      cancelAnimationFrame(t);
      document.removeEventListener("keydown", onKey, true);
      window.removeEventListener("resize", onDismiss);
      window.removeEventListener("scroll", onScroll, true);
      previous?.focus?.({ preventScroll: true });
    };
  }, [anchor, onClose]);

  function onKeyDown(e: React.KeyboardEvent) {
    const items = Array.from(
      panelRef.current?.querySelectorAll<HTMLElement>(
        '[role^="menuitem"]:not([disabled])',
      ) ?? [],
    );
    const i = items.indexOf(document.activeElement as HTMLElement);
    let next = -1;
    if (e.key === "ArrowDown") next = (i + 1) % items.length;
    else if (e.key === "ArrowUp") next = (i - 1 + items.length) % items.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = items.length - 1;
    else if (e.key === "Tab") {
      e.preventDefault();
      onClose();
      return;
    }
    if (next >= 0) {
      e.preventDefault();
      items[next]?.focus();
    }
  }

  if (!mounted) return null;

  return createPortal(
    <AnimatePresence>
      {anchor && (
        <div key="menu-layer">
          {/* Backdrop at z-60, panel at z-62: a card lifted by long-press
              (z-61) sits between them — above the dimming, under the menu. */}
          <motion.div
            className={`fixed inset-0 z-[60] ${dim ? "bg-scrim" : ""}`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            onClick={onClose}
            onContextMenu={(e) => {
              e.preventDefault();
              onClose();
            }}
          />
          <motion.div
            ref={panelRef}
            role="menu"
            aria-label={label}
            onKeyDown={onKeyDown}
            initial={{ opacity: 0, scale: 0.92 }}
            animate={{ opacity: pos ? 1 : 0, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.12 } }}
            transition={{ type: "spring", duration: 0.3, bounce: 0.2 }}
            style={{
              left: pos?.left ?? anchor.x,
              top: pos?.top ?? anchor.y,
              transformOrigin: anchor.align === "right" ? "top right" : "top left",
            }}
            className="fixed z-[62] max-h-[calc(100dvh-1rem)] w-[17.5rem] max-w-[calc(100vw-1rem)] overflow-y-auto rounded-menu bg-[var(--glass-menu)] p-1.5 shadow-[var(--glass-edge),var(--lift-float)] [backdrop-filter:var(--glass-blur)] forced-colors:border"
          >
            {sections
              .filter((s) => s.length > 0)
              .map((section, si) => (
                <div
                  key={si}
                  role="group"
                  className={si > 0 ? "relative mt-1.5 pt-1.5 before:absolute before:inset-x-2.5 before:top-0 before:h-px before:origin-top before:scale-y-50 before:bg-separator" : ""}
                >
                  {section.map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      role={item.checked === undefined ? "menuitem" : "menuitemcheckbox"}
                      disabled={item.disabled}
                      aria-checked={item.checked}
                      onClick={() => {
                        onClose();
                        item.onSelect();
                      }}
                      className={`flex min-h-11 w-full items-center gap-2 rounded-seg px-2.5 text-left text-base outline-none transition-colors hover:bg-fill focus-visible:bg-fill focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-transparent active:bg-fill-strong lg:min-h-8 lg:text-sm disabled:opacity-40 ${
                        item.destructive ? "text-danger" : "text-ink"
                      }`}
                    >
                      <span className="flex w-4 shrink-0 justify-center text-ink">
                        {item.checked && <CheckIcon className="h-4 w-4" />}
                      </span>
                      <span className="min-w-0 flex-1 py-1 leading-snug [overflow-wrap:anywhere]">{item.label}</span>
                      {item.icon && (
                        <span
                          className={`flex h-5 w-5 shrink-0 items-center justify-center ${
                            item.destructive ? "text-danger" : "text-ink"
                          }`}
                        >
                          {item.icon}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              ))}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
