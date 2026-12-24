"use client";

import { usePathname, useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { openCommandPalette } from "@/lib/command-palette-bus";
import { activeTab, useLibraryHref, type TabKey } from "@/lib/last-section";
import { useUnread } from "@/lib/nav-context";
import {
  LibraryFilledIcon,
  LibraryIcon,
  SearchIcon,
  UpNextFilledIcon,
  UpNextIcon,
  UsersFilledIcon,
  UsersIcon,
} from "./icons";

type Rect = { left: number; width: number };

/**
 * Phone and tablet floating glass capsule tab bar — Up Next, Library, Friends —
 * with Search as its own glass circle beside it, as in iOS 26. Supports iOS-style
 * press-and-hold-and-drag: touch down anywhere on the bar and a glass
 * pill tracks your finger, snapping between tabs, and lifts to navigate
 * wherever it lands — a normal tap still navigates instantly.
 *
 * Like Apple's, it doesn't grow with the reader's text size: every rem size is
 * capped at its normal pixel size, or the labels would run into each other.
 * AppSkeleton draws the same shapes.
 */
export function BottomNav() {
  const pathname = usePathname();
  const router = useRouter();
  const libraryHref = useLibraryHref();
  const unread = useUnread();
  const current = activeTab(pathname);
  const ITEMS: { key: TabKey; href: string; label: string; Icon: typeof UpNextIcon; Filled: typeof UpNextIcon; badge?: number }[] = [
    { key: "upnext", href: "/", label: "Up Next", Icon: UpNextIcon, Filled: UpNextFilledIcon },
    { key: "library", href: libraryHref, label: "Library", Icon: LibraryIcon, Filled: LibraryFilledIcon },
    { key: "friends", href: "/friends", label: "Friends", Icon: UsersIcon, Filled: UsersFilledIcon, badge: unread },
  ];
  const isActive = (href: string) =>
    ITEMS.find((i) => i.href === href)?.key === current;

  const containerRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Map<string, HTMLAnchorElement>>(new Map());
  const draggingRef = useRef(false);
  // Mirrors dragHref synchronously so endDrag reads the live value even
  // when pointerup lands in the same batch as the last pointermove.
  const dragHrefRef = useRef<string | null>(null);

  const [dragHref, setDragHref] = useState<string | null>(null);
  const [dragRect, setDragRect] = useState<Rect | null>(null);

  function rectFor(href: string): Rect | null {
    const el = itemRefs.current.get(href);
    const container = containerRef.current;
    if (!el || !container) return null;
    const elRect = el.getBoundingClientRect();
    const containerRect = container.getBoundingClientRect();
    return { left: elRect.left - containerRect.left, width: elRect.width };
  }

  function hrefAtX(clientX: number): string | null {
    let closest: string | null = null;
    let closestDist = Infinity;
    for (const item of ITEMS) {
      const el = itemRefs.current.get(item.href);
      if (!el) continue;
      const r = el.getBoundingClientRect();
      const dist = Math.abs(clientX - (r.left + r.width / 2));
      if (dist < closestDist) {
        closestDist = dist;
        closest = item.href;
      }
    }
    return closest;
  }

  function handlePointerDown(e: React.PointerEvent<HTMLAnchorElement>, href: string) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    draggingRef.current = true;
    dragHrefRef.current = href;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragHref(href);
    setDragRect(rectFor(href));
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!draggingRef.current) return;
    const href = hrefAtX(e.clientX);
    if (href && href !== dragHrefRef.current) {
      dragHrefRef.current = href;
      setDragHref(href);
      setDragRect(rectFor(href));
    }
  }

  function endDrag() {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    const landed = dragHrefRef.current;
    dragHrefRef.current = null;
    if (landed && landed !== pathname) router.push(landed);
    setDragRect(null);
    setDragHref(null);
  }

  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-[min(1rem,16px)] z-30 mx-auto flex max-w-[min(27.5rem,440px)] items-center gap-[min(0.625rem,10px)] lg:hidden"
      style={{ bottom: "calc(min(0.75rem, 12px) + env(safe-area-inset-bottom))" }}
    >
      <div
        ref={containerRef}
        className="glass relative grid min-h-[min(3.875rem,62px)] flex-1 touch-none grid-cols-3 rounded-full p-[min(0.25rem,4px)]"
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        <AnimatePresence>
          {dragRect && (
            <motion.div
              className="pointer-events-none absolute inset-y-[min(0.25rem,4px)] rounded-full bg-fill"
              initial={{ opacity: 0, left: dragRect.left, width: dragRect.width }}
              animate={{ opacity: 1, left: dragRect.left, width: dragRect.width }}
              exit={{ opacity: 0, transition: { duration: 0.15 } }}
              transition={{ type: "spring", stiffness: 500, damping: 32 }}
            />
          )}
        </AnimatePresence>

        {ITEMS.map(({ href, label, Icon, Filled, badge }) => {
          const lit = (dragHref ?? (isActive(href) ? href : null)) === href;
          return (
          <a
            key={href}
            ref={(el) => {
              if (el) itemRefs.current.set(href, el);
            }}
            href={href}
            aria-label={badge ? `${label} ${badge > 9 ? "9+" : badge} unread` : label}
            aria-current={isActive(href) ? (pathname === href ? "page" : "true") : undefined}
            onPointerDown={(e) => handlePointerDown(e, href)}
            onClick={(e) => {
              e.preventDefault();
              if (href !== pathname) router.push(href);
            }}
            className={`relative z-10 flex flex-col items-center justify-center gap-[min(0.125rem,2px)] rounded-full text-[min(0.6875rem,11px)] font-semibold leading-[1.1875] tracking-normal text-ink transition-colors active:bg-fill ${
              lit && !dragRect ? "bg-fill forced-colors:outline" : ""
            }`}
          >
            {/* First in the markup, and with a space, so the visible text reads "Friends 1" like the name. */}
            <span>{label}</span>{" "}
            <span className="relative -order-1">
              {lit ? <Filled className="h-[min(1.5rem,24px)] w-[min(1.5rem,24px)] text-accent-icon" /> : <Icon className="h-[min(1.5rem,24px)] w-[min(1.5rem,24px)]" />}
              {!!badge && (
                <span className="badge absolute -right-[min(0.5rem,8px)] -top-[min(0.25rem,4px)] h-[min(1rem,16px)] min-w-[min(1rem,16px)] px-[min(0.25rem,4px)] text-[min(0.6875rem,11px)]">
                  {badge > 9 ? "9+" : badge}
                </span>
              )}
            </span>
          </a>
          );
        })}
      </div>

      <button
        type="button"
        aria-label="Search"
        onClick={() => openCommandPalette()}
        className="glass flex h-[min(3.875rem,62px)] w-[min(3.875rem,62px)] shrink-0 items-center justify-center rounded-full text-ink transition-transform active:scale-[0.98]"
      >
        <SearchIcon className="h-[min(1.5rem,24px)] w-[min(1.5rem,24px)]" />
      </button>
    </nav>
  );
}
