"use client";

import { useEffect, useState } from "react";
import { addItemToLibrary } from "@/lib/backlog-store";
import { SECTIONS, SECTION_SLUGS, type SectionSlug } from "@/lib/sections";
import type { SearchResult } from "@/lib/types";
import { ShelfCard } from "./ShelfCard";
import { TrendingDetailModal } from "./TrendingDetailModal";
import { Segmented } from "./ui/Controls";
import { Notice } from "./ui/Feedback";

const TYPES = SECTION_SLUGS.map((slug) => ({ value: slug, label: SECTIONS[slug].label }));

/** What's popular right now, per media type — a lightweight discovery shelf, not tied to the user's own library. */
export function TrendingSection({ userId }: { userId: string | null }) {
  const [slug, setSlug] = useState<SectionSlug>("games");
  const [load, setLoad] = useState<{
    slug: SectionSlug;
    results: SearchResult[];
    notice: string | null;
  } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [selected, setSelected] = useState<SearchResult | null>(null);
  const [added, setAdded] = useState<Set<string>>(new Set());

  // `load` tags each response with the slug it answers, so a stale response
  // for a slug the user has since switched away from is simply ignored.
  useEffect(() => {
    let alive = true;
    const section = SECTIONS[slug];
    fetch(`/api/trending?type=${section.mediaType}`)
      .then((res) => res.json())
      .then((data) => {
        if (!alive) return;
        setLoad(
          data.error
            ? { slug, results: [], notice: data.message ?? "Couldn't load trending titles." }
            : { slug, results: data.results ?? [], notice: null },
        );
      })
      .catch(() => {
        if (alive) {
          setLoad({ slug, results: [], notice: "Couldn't load trending titles — try again." });
        }
      });
    return () => {
      alive = false;
    };
  }, [slug, attempt]);

  const loading = load?.slug !== slug;
  const results = loading ? null : load?.results ?? null;
  const notice = loading ? null : load?.notice ?? null;
  const selectedSection = selected ? SECTIONS[slug] : null;

  async function handleAdd(r: SearchResult) {
    if (!userId) return { error: "Not signed in." };
    const section = SECTIONS[slug];
    const { error } = await addItemToLibrary({
      mediaType: section.mediaType,
      externalId: r.externalId,
      title: r.title,
      coverUrl: r.coverUrl,
      releaseYear: r.year,
      genres: r.genres,
      meta: r.meta,
    });
    if (!error || error === "duplicate") {
      setAdded((prev) => new Set(prev).add(r.externalId));
    }
    return { error };
  }

  return (
    <section className="mt-7 lg:mt-9">
      <div className="mb-3 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <h2 className="type-heading text-ink">Trending Now</h2>
        <Segmented
          role="pressed"
          label="Trending type"
          options={TYPES}
          value={slug}
          onChange={setSlug}
          className="lg:w-75"
        />
      </div>

      {notice && (
        <Notice
          kind="error"
          action={
            <button
              type="button"
              onClick={() => {
                setLoad(null);
                setAttempt((n) => n + 1);
              }}
              className="btn"
            >
              Try again
            </button>
          }
        >
          {notice}
        </Notice>
      )}

      {!notice && results == null && (
        <div aria-hidden className="shelf motion-safe:animate-pulse">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i}>
              <div className="aspect-[2/3] rounded-poster bg-fill" />
              <div className="mt-2.5 h-3.5 w-4/5 rounded bg-fill" />
              <div className="mt-2 h-3 w-1/3 rounded bg-fill" />
            </div>
          ))}
        </div>
      )}

      {!notice && results && results.length === 0 && (
        <p className="type-secondary">Nothing trending right now — check back later.</p>
      )}

      {!notice && results && results.length > 0 && (
        <div className="shelf">
          {results.map((r) => (
            <ShelfCard
              key={r.externalId}
              onClick={() => setSelected(r)}
              coverUrl={r.coverUrl}
              title={r.title}
              subtitle={r.year}
              added={added.has(r.externalId)}
            />
          ))}
        </div>
      )}

      <TrendingDetailModal
        result={selected}
        section={selectedSection}
        alreadyAdded={selected ? added.has(selected.externalId) : false}
        onClose={() => setSelected(null)}
        onAdd={handleAdd}
      />
    </section>
  );
}
