"use client";

import Link from "next/link";
import {
  createContext,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import { ChevronLeftIcon } from "../icons";

/** What the current page has told the phone bar about itself. */
export type BarHeader = {
  title: string;
  eyebrow: boolean;
  below: boolean;
  heading: HTMLElement;
};

type PageBar = {
  header: BarHeader | null;
  setHeader: (h: BarHeader | null) => void;
  leading: HTMLElement | null;
  setLeading: (el: HTMLElement | null) => void;
  actions: HTMLElement | null;
  setActions: (el: HTMLElement | null) => void;
};

const PageBarContext = createContext<PageBar | null>(null);
export const usePageBar = () => useContext(PageBarContext);

/** Joins the phone bar (Nav, mounted once) to whichever page is showing. */
export function PageBarProvider({ children }: { children: React.ReactNode }) {
  const [header, setHeader] = useState<BarHeader | null>(null);
  const [leading, setLeading] = useState<HTMLElement | null>(null);
  const [actions, setActions] = useState<HTMLElement | null>(null);
  const value = useMemo(
    () => ({ header, setHeader, leading, setLeading, actions, setActions }),
    [header, leading, actions],
  );
  return <PageBarContext.Provider value={value}>{children}</PageBarContext.Provider>;
}

// In rem, like Tailwind's lg: at larger browser text both move together.
const DESKTOP = "(min-width: 64rem)";
function subscribeDesktop(cb: () => void) {
  const mq = window.matchMedia(DESKTOP);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}
/** True where the sidebar shows (Tailwind's `lg` and up). */
export function useIsDesktop() {
  return useSyncExternalStore(
    subscribeDesktop,
    () => window.matchMedia(DESKTOP).matches,
    () => false,
  );
}

/**
 * A page's large title. On phones its buttons join the bell and avatar in the
 * bar at the top, and the title shrinks into that bar on scroll. On desktop
 * they sit at the end of the title's line.
 *
 * Render it as a direct child of the page's outermost element, first, with no
 * top padding above it.
 */
export function PageHeader({
  title,
  eyebrow,
  subtitle,
  back,
  below = Boolean(back),
  actions,
  toolbar,
  children,
}: {
  title: string;
  /** A small line above the title, such as the date. */
  eyebrow?: React.ReactNode;
  subtitle?: React.ReactNode;
  /** Round back button on phones; desktop has the sidebar, unless `always`. */
  back?: { label: string; href?: string; onClick?: () => void; always?: boolean };
  /** Phone: title on its own line under the buttons. For long titles; always so with `back`. */
  below?: boolean;
  /** Buttons for this page: `btn-round` on phones, `btn` or `btn-round` on desktop. */
  actions?: React.ReactNode;
  /** Desktop only: controls after the title. Makes the header stick, as glass. */
  toolbar?: React.ReactNode;
  /** Anything under the title. */
  children?: React.ReactNode;
}) {
  const desktop = useIsDesktop();
  const bar = usePageBar();
  const setHeader = bar?.setHeader;
  const heading = useRef<HTMLHeadingElement>(null);
  const hasEyebrow = Boolean(eyebrow) && !below;

  useLayoutEffect(() => {
    if (!setHeader || !heading.current) return;
    setHeader({ title, eyebrow: hasEyebrow, below, heading: heading.current });
    return () => setHeader(null);
  }, [setHeader, title, hasEyebrow, below]);

  const backClass = "btn-round";
  const backButton =
    back &&
    (back.href ? (
      <Link href={back.href} onClick={back.onClick} aria-label={back.label} title={back.label} className={backClass}>
        <ChevronLeftIcon aria-hidden />
      </Link>
    ) : (
      <button type="button" onClick={back.onClick} aria-label={back.label} title={back.label} className={backClass}>
        <ChevronLeftIcon aria-hidden />
      </button>
    ));
  const showToolbar = desktop && Boolean(toolbar);

  return (
    <header
      className="page-header"
      data-below={below ? "" : undefined}
      data-toolbar={showToolbar ? "" : undefined}
    >
      {!desktop && bar?.leading && backButton && createPortal(backButton, bar.leading)}
      {!desktop && bar?.actions && actions && createPortal(actions, bar.actions)}
      {eyebrow && <p className="page-eyebrow type-footnote font-semibold">{eyebrow}</p>}
      <div className="flex flex-wrap items-center gap-2">
        {desktop && back?.always && backButton}
        <h1 ref={heading} className={`type-large min-w-0 text-ink [overflow-wrap:anywhere] ${showToolbar ? "mr-4" : ""}`}>
          {title}
        </h1>
        {showToolbar && toolbar}
        {desktop && actions && (
          <div className="ml-auto flex max-w-full flex-wrap items-center gap-2">{actions}</div>
        )}
      </div>
      {subtitle && <p className="type-secondary mt-1 text-pretty">{subtitle}</p>}
      {children}
    </header>
  );
}
