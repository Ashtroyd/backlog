"use client";

import { motion } from "motion/react";
import { SECTION_BY_MEDIA } from "@/lib/sections";
import type { SharedEntry } from "@/lib/shared-backlog";
import { Avatar } from "@/components/Avatar";
import { CheckIcon } from "@/components/icons";
import { PosterTile, TILE_SIZES } from "../friends/parts";

export function SharedItemCard({
  entry,
  onClick,
}: {
  entry: SharedEntry;
  onClick: () => void;
}) {
  const { item, friend } = entry;
  const section = SECTION_BY_MEDIA[item.media_type];
  const doneLabel = item.media_type === "game" ? "Played together" : "Watched together";

  return (
    <motion.div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onClick();
        }
      }}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.12 } }}
      transition={{ duration: 0.2 }}
      className="min-w-0 cursor-pointer rounded-poster text-left active:opacity-80"
    >
      <PosterTile
        title={item.title}
        coverUrl={item.cover_url}
        sizes={TILE_SIZES}
        badge={
          item.status === "completed" && (
            <span
              aria-hidden
              className="absolute bottom-1.5 right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-white text-[#1f7a35] shadow"
            >
              <CheckIcon className="h-3 w-3" />
            </span>
          )
        }
      >
        <span className="block truncate">
          {section.label}
          {item.release_year ? ` · ${item.release_year}` : ""}
        </span>
        <span className="flex items-center gap-1 pt-0.5">
          <Avatar profile={friend} size={16} />
          <span className="truncate">{friend.display_name}</span>
        </span>
        {item.status === "completed" && (
          <span className="block truncate font-semibold text-done">{doneLabel}</span>
        )}
      </PosterTile>
    </motion.div>
  );
}
