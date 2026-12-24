"use client";

import { SECTION_BY_MEDIA } from "@/lib/sections";
import type { BacklogItem } from "@/lib/types";
import { HeartIcon } from "@/components/icons";
import { PosterTile } from "./parts";

/** A single favourite: cover with a heart badge and the section label. */
export function FavouriteCard({ item }: { item: BacklogItem }) {
  const section = SECTION_BY_MEDIA[item.media_type];
  return (
    <div>
      <PosterTile
        title={item.title}
        coverUrl={item.cover_url}
        sizes="150px"
        badge={
          <span className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-black/55 text-white">
            <HeartIcon aria-hidden className="h-3.5 w-3.5" fill="currentColor" />
          </span>
        }
      >
        <span className="block truncate">Favourite {section.singular}</span>
      </PosterTile>
    </div>
  );
}
