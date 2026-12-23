"use client";

import { motion } from "motion/react";
import { CoverImage } from "./CoverImage";
import { StarRating } from "./StarRating";
import { CheckIcon } from "./icons";

/** A poster on one of Up Next's shelves, with its name and a line or two under it. */
export function ShelfCard({
  onClick,
  coverUrl,
  title,
  subtitle,
  ratingValue,
  coverLayoutId,
  added = false,
}: {
  onClick: () => void;
  coverLayoutId?: string;
  coverUrl: string | null;
  title: string;
  subtitle?: React.ReactNode;
  ratingValue?: number | null;
  /** A tick on the poster: it's in your library now. */
  added?: boolean;
}) {
  return (
    <button type="button" onClick={onClick} title={title} className="group flex flex-col rounded-poster text-left">
      <motion.div
        layoutId={coverLayoutId}
        className="relative aspect-[2/3] w-full overflow-hidden rounded-poster shadow-poster transition-shadow duration-200 group-hover:shadow-float group-active:opacity-80"
      >
        <CoverImage src={coverUrl} title={title} sizes="128px" />
        {added && (
          <span className="absolute bottom-2 right-2 flex h-5 w-5 items-center justify-center rounded-full bg-white text-[#1f7a35] shadow-thumb">
            <CheckIcon className="h-3.5 w-3.5" />
          </span>
        )}
      </motion.div>
      <span className="mt-2 block w-full truncate text-subhead font-semibold tracking-[-0.02em] text-ink">{title}</span>
      {ratingValue != null && (
        <span className="mt-0.5 block">
          <StarRating value={ratingValue} size={11} />
        </span>
      )}
      {subtitle && <span className="mt-0.5 block w-full truncate text-footnote text-muted">{subtitle}</span>}
    </button>
  );
}
