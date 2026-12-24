"use client";

import { useEffect, useState } from "react";
import { onWelcomeOpen } from "@/lib/welcome-bus";
import { Modal } from "./Modal";
import { ChatIcon, LibraryIcon, SearchIcon, UpNextIcon } from "./icons";

const FEATURES = [
  {
    Icon: SearchIcon,
    title: "Add anything",
    body: "Search games, movies, series and anime. Covers and details fill themselves in — or import from Steam, Letterboxd or MyAnimeList.",
  },
  {
    Icon: LibraryIcon,
    title: "Track it at a glance",
    body: "Progress and status show right on the cover. Touch and hold (or right-click) a title for quick actions.",
  },
  {
    Icon: UpNextIcon,
    title: "Pick up where you left off",
    body: "Up Next keeps what you're in the middle of front and centre, with +1 episode a tap away.",
  },
  {
    Icon: ChatIcon,
    title: "Share it with friends",
    body: "Browse friends' shelves, compare ratings, and send recommendations they can add in one tap.",
  },
];

/**
 * A "What's New"-style welcome, in place of a spotlight tour: one sheet,
 * a few feature rows, one Continue button. Opened on first visit by
 * AppShell and any time from the account sheet.
 */
export function WelcomeSheet() {
  const [open, setOpen] = useState(false);
  useEffect(() => onWelcomeOpen(() => setOpen(true)), []);
  const close = () => setOpen(false);

  return (
    <Modal open={open} onClose={close} sheet>
      <div className="flex min-h-full flex-col">
        <div className="mx-auto max-w-[25rem] flex-1 px-5 pb-8 pt-14 sm:pt-12">
          <h2 className="text-balance text-center text-[2.125rem] font-bold leading-[2.5625rem] tracking-[-0.022em] text-ink">
            Welcome to Backlog
          </h2>
          <ul className="mt-9 space-y-7">
            {FEATURES.map(({ Icon, title, body }) => (
              <li key={title} className="flex gap-4">
                <Icon aria-hidden className="mt-0.5 h-7 w-7 shrink-0 text-ink" />
                <div>
                  <p className="text-[1.0625rem] font-semibold leading-[1.375rem] text-ink">{title}</p>
                  <p className="mt-0.5 text-subhead leading-5 text-muted">{body}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
        {/* Pinned to the bottom, as in Apple's welcome screens, so it's
            always in reach however tall the list runs. */}
        <div className="sticky bottom-0 bg-(--glass-bar) p-4 shadow-[0_-0.5px_0_var(--separator)] [-webkit-backdrop-filter:var(--glass-blur)] [backdrop-filter:var(--glass-blur)]">
          <button type="button" onClick={close} className="btn btn-large btn-prominent mx-auto flex w-full max-w-90">
            Continue
          </button>
        </div>
      </div>
    </Modal>
  );
}
