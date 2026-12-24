"use client";

import Link from "next/link";
import { SegmentThumb } from "./ui/Controls";

export type Segment = { href: string; label: string; active: boolean; badge?: number };

/**
 * iOS-style segmented control whose segments are links — used to switch
 * between sibling pages (Library: Games · Movies · Series · Anime; Friends:
 * People · Messages · Shared). The raised thumb slides between segments.
 */
export function SegmentedNav({
  id,
  label,
  segments,
}: {
  /** Unique per control, so each one's sliding thumb animates independently. */
  id: string;
  label: string;
  segments: Segment[];
}) {
  return (
    <nav
      aria-label={label}
      className="seg w-full sm:max-w-md"
    >
      {segments.map((s) => (
        <Link
          key={s.href}
          href={s.href}
          aria-current={s.active ? "page" : undefined}
          className="seg-item"
        >
          {s.active && <SegmentThumb id={id} />}
          <span className="relative truncate">{s.label}</span>{" "}
          {!!s.badge && s.badge > 0 && (
            <span className="badge relative">
              {s.badge > 9 ? "9+" : s.badge}
            </span>
          )}
        </Link>
      ))}
    </nav>
  );
}
