"use client";

import Link from "next/link";
import { createPortal } from "react-dom";
import type { Profile } from "@/lib/types";
import { Avatar } from "@/components/Avatar";
import { ChevronLeftIcon } from "@/components/icons";
import { useIsDesktop, usePageBar } from "@/components/ui/PageHeader";

/**
 * A conversation's top bar: back, then who it's with. On phones it goes into
 * the app's own bar beside the bell and avatar; there is no large title.
 */
export function ChatBar({ friend }: { friend?: Profile }) {
  const desktop = useIsDesktop();
  const bar = usePageBar();

  const content = (
    <>
      <Link href="/messages" aria-label="Back to messages" title="Back to messages" className="btn-round">
        <ChevronLeftIcon aria-hidden />
      </Link>
      {friend && (
        <Link
          href={`/friends/${friend.username}`}
          className="flex min-h-11 min-w-0 items-center gap-2.5 rounded-field pr-2 active:opacity-65"
        >
          <Avatar profile={friend} size={32} />
          <span className="min-w-0">
            <span className="block truncate text-subhead font-semibold leading-tight text-ink">
              {friend.display_name}
            </span>
            <span className="block truncate text-caption2 text-muted">@{friend.username}</span>
          </span>
        </Link>
      )}
    </>
  );

  if (desktop)
    return (
      <header className="page-header" data-toolbar="">
        <div className="flex items-center gap-3">{content}</div>
      </header>
    );
  // Taken out of the bar's grid, so a long name gets all the room up to the bell.
  return bar?.leading
    ? createPortal(
        <div className="absolute left-0 top-0 flex w-[calc(100vw-2*var(--gutter)-var(--bar-trailing,6rem)-0.5rem)] items-center gap-2.5">
          {content}
        </div>,
        bar.leading,
      )
    : null;
}
