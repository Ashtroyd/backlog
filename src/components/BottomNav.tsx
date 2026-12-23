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
      className="fixed inset-x-4 z-30 mx-auto flex max-w-[27.5rem] items-center gap-2.5 lg:hidden"
      style={{ bottom: "calc(0.75rem + env(safe-area-inset-bottom))" }}
    >
      <div
        ref={containerRef}
        className="glass relative grid min-h-[3.875rem] flex-1 touch-none grid-cols-3 rounded-full p-1"
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        <AnimatePresence>
          {dragRect && (
            <motion.div
              className="pointer-events-none absolute inset-y-1 rounded-full bg-fill"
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
            aria-label={badge ? `${label}, ${badge} unread` : label}
            aria-current={isActive(href) ? (pathname === href ? "page" : "true") : undefined}
            onPointerDown={(e) => handlePointerDown(e, href)}
            onClick={(e) => {
              e.preventDefault();
              if (href !== pathname) router.push(href);
            }}
            className={`relative z-10 flex flex-col items-center justify-center gap-0.5 rounded-full text-[0.6875rem] font-semibold leading-[1.1875] tracking-normal text-ink transition-colors active:bg-fill ${
              lit && !dragRect ? "bg-fill forced-colors:outline" : ""
            }`}
          >
            <span className="relative">
              {lit ? <Filled className="h-6 w-6 text-accent-icon" /> : <Icon className="h-6 w-6" />}
              {!!badge && (
                <span className="badge absolute -right-2 -top-1">
                  {badge > 9 ? "9+" : badge}
                </span>
              )}
            </span>
            {label}
          </a>
          );
        })}
      </div>

      <button
        type="button"
        aria-label="Search"
        onClick={() => openCommandPalette()}
        className="glass flex h-[3.875rem] w-[3.875rem] shrink-0 items-center justify-center rounded-full text-ink transition-transform active:scale-[0.98]"
      >
        <SearchIcon className="h-6 w-6" />
      </button>
    </nav>
  );
}
