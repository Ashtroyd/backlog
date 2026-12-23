"use client";

import { SECTIONS, SECTION_SLUGS } from "@/lib/sections";
import type { BacklogItem } from "@/lib/types";
import { StarRating } from "@/components/StarRating";
import { ListGroup, ListRow } from "@/components/ui/List";

/** Compact library stats: headline numbers, per-section counts, yearly bars. */
export function StatsPanel({ items }: { items: BacklogItem[] }) {
  if (items.length === 0) return null;

  const completed = items.filter((i) => i.status === "completed");
  const rated = items.filter((i) => i.rating != null);
  const avg =
    rated.length > 0
      ? rated.reduce((a, i) => a + (i.rating ?? 0), 0) / rated.length
      : null;

  const thisYear = new Date().getFullYear();
  const completedIn = (year: number) =>
    completed.filter(
      (i) => i.completed_at && new Date(i.completed_at).getFullYear() === year,
    ).length;

  const years = [4, 3, 2, 1, 0].map((back) => thisYear - back);
  const yearCounts = years.map((y) => ({ year: y, n: completedIn(y) }));
  const maxYear = Math.max(1, ...yearCounts.map((c) => c.n));

  const tiles = [
    { label: "Titles", value: String(items.length) },
    { label: "Completed", value: String(completed.length) },
    { label: `Done in ${thisYear}`, value: String(completedIn(thisYear)) },
    { label: "Avg rating", value: avg != null ? avg.toFixed(1) : "–" },
  ];

  return (
    <div className="space-y-6">
      <div className="list-group grid grid-cols-2">
        {tiles.map((t) => (
          <div
            key={t.label}
            className="border-line px-[min(1rem,8%)] py-4 even:border-l-[0.5px] [&:nth-child(n+3)]:border-t-[0.5px]"
          >
            <p className="type-footnote">{t.label}</p>
            <p className="type-stat text-ink">{t.value}</p>
            {t.label === "Avg rating" && avg != null && (
              <div className="mt-1">
                <StarRating value={Math.round(avg * 2) / 2} size={12} />
              </div>
            )}
          </div>
        ))}
      </div>

      <ListGroup>
        {SECTION_SLUGS.map((slug) => {
          const n = items.filter(
            (i) => i.media_type === SECTIONS[slug].mediaType,
          ).length;
          if (n === 0) return null;
          return (
            <ListRow
              key={slug}
              title={SECTIONS[slug].label}
              trailing={<span className="tabular-nums text-muted">{n}</span>}
            />
          );
        })}
      </ListGroup>

      {completed.length > 0 && (
        <ListGroup heading="Completed per year">
          <div className="flex items-end justify-between gap-[min(0.5rem,1%)] px-[min(1rem,4%)] pb-3 pt-4">
            {yearCounts.map(({ year, n }) => (
              <div key={year} className="flex min-w-0 flex-1 flex-col items-center gap-1 tabular-nums">
                <span className="text-caption2 text-ink">{n}</span>
                <div
                  className={`w-8 max-w-[80%] forced-colors:bg-[CanvasText] ${n > 0 ? "rounded-t" : ""} ${
                    n > 0 && n === maxYear ? "bg-bar-strong" : "bg-bar"
                  }`}
                  style={{ height: n > 0 ? `${8 + (n / maxYear) * 72}px` : "2px" }}
                />
                <span className="text-caption2 text-muted">{year}</span>
              </div>
            ))}
          </div>
        </ListGroup>
      )}
    </div>
  );
}
