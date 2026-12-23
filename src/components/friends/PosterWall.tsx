"use client";

import Link from "next/link";
import { useState } from "react";
import { SECTIONS, SECTION_BY_MEDIA, SECTION_SLUGS } from "@/lib/sections";
import type { BacklogItem } from "@/lib/types";
import {
  WALL_PAGE,
  wallCounts,
  wallItems,
  type WallScope,
  type WallSort,
} from "@/lib/poster-wall";
import { CoverImage } from "@/components/CoverImage";
import { StarIcon } from "@/components/icons";
import { Segmented } from "@/components/ui/Controls";

/**
 * Everything a person has finished as a dense wall of covers, newest first
 * or best rated first. Own posters link into the library; a friend's open
 * through onOpen.
 */
export function PosterWall({
  items,
  heading,
  emptyText,
  onOpen,
}: {
  items: BacklogItem[];
  heading: string;
  emptyText?: string;
  onOpen?: (item: BacklogItem) => void;
}) {
  const [scope, setScope] = useState<WallScope>("all");
  const [sort, setSort] = useState<WallSort>("recent");
  const [expanded, setExpanded] = useState(false);

  const counts = wallCounts(items);
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  if (total === 0 && !emptyText) return null;

  const scopes: { value: WallScope; label: string; count: number }[] = [
    { value: "all", label: "All", count: total },
    ...SECTION_SLUGS.map((s) => ({
      value: SECTIONS[s].mediaType,
      label: SECTIONS[s].label,
      count: counts[SECTIONS[s].mediaType],
    })).filter((s) => s.count > 0),
  ];
  const active = scopes.some((s) => s.value === scope) ? scope : "all";
  const wall = wallItems(items, active, sort);
  const shown = expanded ? wall : wall.slice(0, WALL_PAGE);

  return (
    <section aria-labelledby="poster-wall-heading">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-[1_1_6rem]">
          <h2 id="poster-wall-heading" className="type-heading break-words text-ink">
            {heading}
          </h2>
          {total > 0 && <p className="type-secondary">{total} finished</p>}
        </div>
        {total > 0 && (
          <Segmented
            label="Sort wall"
            options={[
              { value: "recent", label: "Recent" },
              { value: "rating", label: "Top rated" },
            ]}
            value={sort}
            onChange={setSort}
            className="w-[11.25rem] max-w-full shrink-0"
          />
        )}
      </div>

      {total === 0 ? (
        <p className="type-secondary">{emptyText}</p>
      ) : (
        <>
          {scopes.length > 2 && (
            // WordFilter's look; these have always been radios.
            <div role="radiogroup" aria-label="Show on wall" className="word-filter mb-2">
              {scopes.map((s) => (
                <button
                  key={s.value}
                  type="button"
                  role="radio"
                  aria-checked={active === s.value}
                  onClick={() => {
                    setScope(s.value);
                    setExpanded(false);
                  }}
                >
                  <span>
                    {s.label}{" "}
                    <span className={`font-normal tabular-nums ${active === s.value ? "" : "text-muted"}`}>
                      {s.count}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          )}

          <ul className="grid grid-cols-4 gap-x-2 gap-y-2.5 sm:grid-cols-6 md:grid-cols-8 lg:grid-cols-10">
            {shown.map((item) => (
              <li key={item.id}>
                <Poster item={item} onOpen={onOpen} />
              </li>
            ))}
          </ul>

          {wall.length > WALL_PAGE && (
            <button
              type="button"
              onClick={() => setExpanded(!expanded)}
              className="btn-plain mt-4"
            >
              {expanded ? "Show less" : `Show all ${wall.length}`}
            </button>
          )}
        </>
      )}
    </section>
  );
}

function Poster({
  item,
  onOpen,
}: {
  item: BacklogItem;
  onOpen?: (item: BacklogItem) => void;
}) {
  const label = `${item.title}${item.rating ? `, rated ${item.rating} of 5` : ""}`;
  const body = (
    <>
      <div className="relative aspect-[2/3] overflow-hidden rounded-thumb bg-fill shadow-poster transition-[filter] group-hover:brightness-105 group-active:opacity-80">
        <CoverImage
          src={item.cover_url}
          title={item.title}
          sizes="(min-width: 1024px) 96px, (min-width: 640px) 16vw, 25vw"
        />
      </div>
      <p className="mt-1 flex h-4 items-center gap-0.5 text-caption2 text-muted">
        {item.rating ? (
          <>
            <StarIcon className="h-3 w-3 text-star" aria-hidden />
            {item.rating}
          </>
        ) : null}
      </p>
    </>
  );
  const className =
    "group block w-full rounded-thumb text-left";
  if (onOpen)
    return (
      <button
        type="button"
        onClick={() => onOpen(item)}
        aria-label={label}
        title={item.title}
        className={className}
      >
        {body}
      </button>
    );
  return (
    <Link
      href={`/${SECTION_BY_MEDIA[item.media_type].slug}?item=${item.id}`}
      aria-label={label}
      title={item.title}
      className={className}
    >
      {body}
    </Link>
  );
}
