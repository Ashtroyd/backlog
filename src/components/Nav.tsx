"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { useAuth } from "@/lib/backlog-store";
import { useOpenAccount } from "@/lib/nav-context";
import { NotificationCenter } from "./NotificationCenter";
import { Avatar } from "./Avatar";
import { usePageBar } from "./ui/PageHeader";

/**
 * Top bar for phones and tablets (the sidebar takes over at lg): the page's
 * own buttons, notifications and your avatar. Clear at the top of a page; as
 * the page's large title scrolls away it turns to glass and shows the title
 * small. The page fills it in through <PageHeader>; a page without one gets
 * the bell and avatar on a row of their own.
 */
export default function Nav() {
  const pathname = usePathname();
  const { profile } = useAuth();
  const openAccount = useOpenAccount();
  const page = usePageBar();
  const header = page?.header ?? null;
  const barRef = useRef<HTMLDivElement>(null);
  const trailingRef = useRef<HTMLDivElement>(null);

  // Written straight to the elements, so scrolling never re-renders.
  useEffect(() => {
    const bar = barRef.current;
    if (!bar) return;
    const root = document.documentElement;
    let frame = 0;
    const update = () => {
      frame = 0;
      const scrolled = window.scrollY > 6;
      let gone = false;
      if (header) {
        // The large title counts as gone once most of it is above the screen.
        const { bottom } = header.heading.getBoundingClientRect();
        gone = scrolled && bottom < (header.below ? 52 : 26);
      }
      root.toggleAttribute("data-scrolled", scrolled);
      bar.toggleAttribute("data-compact", gone);
      bar.toggleAttribute("data-glass", header && !header.below ? gone : scrolled);
    };
    const onScroll = () => {
      frame ||= requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [header]);

  // How much room the buttons take, so a large title beside them wraps in time.
  useEffect(() => {
    const el = trailingRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() =>
      document.documentElement.style.setProperty("--bar-trailing", `${el.offsetWidth}px`),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div
      ref={barRef}
      className="page-bar lg:hidden"
      data-header={header ? "" : undefined}
      data-eyebrow={header?.eyebrow ? "" : undefined}
    >
      <div className="page-bar-row">
        <span aria-hidden className="page-bar-glass" />
        <div ref={page?.setLeading} className="flex min-h-11 items-center" />
        <span aria-hidden className="page-bar-title truncate text-center text-[1.0625rem] font-semibold leading-snug text-ink">
          {header?.title}
        </span>
        <div className="flex justify-end">
          <div ref={trailingRef} className="flex items-center gap-2">
            <div ref={page?.setActions} className="flex items-center gap-2 empty:hidden" />
            <NotificationCenter />
            {profile && (
              <button
                type="button"
                onClick={openAccount}
                title="Account"
                aria-label="Account"
                className="-mx-1.5 flex h-11 w-11 items-center justify-center rounded-full transition-opacity hover:opacity-80 active:opacity-60"
              >
                <span
                  className={`flex rounded-full ${
                    pathname === "/profile" ? "ring-2 ring-accent ring-offset-2 ring-offset-page" : ""
                  }`}
                >
                  <Avatar profile={profile} size={32} />
                </span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
