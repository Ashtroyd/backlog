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
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2
            id="poster-wall-heading"
            className="font-display text-xl font-bold text-ink"
          >
            {heading}
          </h2>
          {total > 0 && (
            <p className="mt-0.5 text-sm text-muted">
              {total} finished
            </p>
          )}
        </div>
        {total > 0 && (
          <div
            role="radiogroup"
            aria-label="Sort wall"
            className="flex rounded-[10px] bg-ivory p-0.5"
          >
            {(
              [
                ["recent", "Recent"],
                ["rating", "Top rated"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={sort === value}
                onClick={() => setSort(value)}
                className={`min-h-9 rounded-lg px-3 text-footnote ${
                  sort === value
                    ? "bg-surface font-semibold text-ink shadow-[0_1px_3px_rgba(0,0,0,0.12),0_0_0_0.5px_rgba(0,0,0,0.04)]"
                    : "font-medium text-muted hover:text-ink"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      {total === 0 ? (
        <p className="rounded-2xl border border-line bg-surface p-5 text-sm text-muted">
          {emptyText}
        </p>
      ) : (
        <>
          {scopes.length > 2 && (
            <div
              role="radiogroup"
              aria-label="Show on wall"
              className="mb-4 flex flex-wrap gap-1.5"
            >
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
                  className={`rounded-full px-3.5 py-1.5 text-footnote font-medium transition-colors ${
                    active === s.value
                      ? "bg-ink text-paper"
                      : "text-muted hover:bg-ivory hover:text-ink"
                  }`}
                >
                  {s.label}{" "}
                  <span
                    className={active === s.value ? "text-paper/60" : "text-muted"}
                  >
                    {s.count}
                  </span>
                </button>
              ))}
            </div>
          )}

          <ul className="grid grid-cols-4 gap-2 sm:grid-cols-6 sm:gap-2.5 lg:grid-cols-8">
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
              className="mt-4 min-h-11 text-sm font-medium text-accent transition-colors hover:text-accent-hover"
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
      <div className="relative aspect-[2/3] overflow-hidden rounded-md bg-ivory shadow-[0_1px_2px_rgba(0,0,0,0.12),0_0_0_0.5px_rgba(0,0,0,0.06)] transition-transform duration-200 group-hover:-translate-y-0.5">
        <CoverImage
          src={item.cover_url}
          title={item.title}
          sizes="(min-width: 1024px) 110px, (min-width: 640px) 16vw, 25vw"
          className="object-cover"
        />
      </div>
      <p className="mt-1 flex h-4 items-center gap-0.5 text-caption2 text-muted">
        {item.rating ? (
          <>
            <StarIcon className="h-3 w-3 text-accent" aria-hidden />
            {item.rating}
          </>
        ) : null}
      </p>
    </>
  );
  const className =
    "group block w-full text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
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
