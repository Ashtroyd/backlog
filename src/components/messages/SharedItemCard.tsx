"use client";

import { useState } from "react";
import { addItemToLibrary } from "@/lib/backlog-store";
import { SECTION_BY_MEDIA } from "@/lib/sections";
import type { SharedItem } from "@/lib/messages";
import { CoverImage } from "@/components/CoverImage";
import { CheckIcon, PlusIcon, SpinnerIcon } from "@/components/icons";

/** A recommendation card carried in a message; recipients can add it. */
export function SharedItemCard({
  item,
  mine,
}: {
  item: SharedItem;
  mine: boolean;
}) {
  const section = SECTION_BY_MEDIA[item.media_type];
  const [state, setState] = useState<"idle" | "adding" | "added" | "have">("idle");

  async function add() {
    setState("adding");
    const { error } = await addItemToLibrary({
      mediaType: item.media_type,
      externalId: item.external_id,
      title: item.title,
      coverUrl: item.cover_url,
      releaseYear: item.release_year,
      genres: item.genres,
      meta: {},
    });
    setState(!error ? "added" : error === "duplicate" ? "have" : "idle");
  }

  return (
    <div className="w-65 max-w-full overflow-hidden rounded-group bg-group forced-colors:border">
      <div className="flex items-center gap-3 p-3">
        <div className="relative h-21 w-14 shrink-0 overflow-hidden rounded-thumb bg-fill shadow-poster">
          <CoverImage src={item.cover_url} title={item.title} sizes="56px" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-caption2 text-muted">{section.label}</p>
          <p className="mt-0.5 line-clamp-2 break-words text-subhead font-semibold leading-tight text-ink">
            {item.title}
          </p>
          <p className="mt-0.5 truncate text-footnote text-muted">
            {[item.release_year, item.genres.slice(0, 2).join(", ")]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
      </div>
      {!mine && (
        <button
          type="button"
          onClick={add}
          disabled={state !== "idle"}
          className={`flex min-h-11 w-full items-center justify-center gap-1.5 border-t-[0.5px] border-line text-subhead font-semibold ${
            state === "added" || state === "have"
              ? "text-done"
              : "cursor-pointer text-accent hover:bg-fill active:bg-fill"
          }`}
        >
          {state === "adding" ? (
            <SpinnerIcon aria-hidden className="h-4 w-4 animate-spin" />
          ) : state === "added" ? (
            <>
              <CheckIcon aria-hidden className="h-4 w-4" /> Added to backlog
            </>
          ) : state === "have" ? (
            <>
              <CheckIcon aria-hidden className="h-4 w-4" /> Already in your backlog
            </>
          ) : (
            <>
              <PlusIcon aria-hidden className="h-4 w-4" /> Add to backlog
            </>
          )}
        </button>
      )}
    </div>
  );
}
