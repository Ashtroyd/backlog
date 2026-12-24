"use client";

import { useState } from "react";
import { searchTitles, useDebouncedSearch } from "@/lib/use-debounced-search";
import type { Section } from "@/lib/sections";
import type { AddInput } from "@/lib/backlog-store";
import type { SearchResult } from "@/lib/types";
import { Modal } from "./Modal";
import { ResultRow, ResultRowsLoading, SearchSheetBar } from "./SearchSheet";
import { Notice } from "./ui/Feedback";

/** Search-and-add dialog. Stays open after adding so you can queue up several titles. */
export function AddModal({
  open,
  onClose,
  section,
  existingIds,
  onAdd,
}: {
  open: boolean;
  onClose: () => void;
  section: Section;
  existingIds: Set<string>;
  onAdd: (input: AddInput) => Promise<{ error: string | null }>;
}) {
  const [query, setQuery] = useState("");
  const [addingId, setAddingId] = useState<string | null>(null);
  const [added, setAdded] = useState<Set<string>>(new Set());
  const [addError, setAddError] = useState<string | null>(null);

  // Fresh slate every time the dialog opens — adjusted during render rather
  // than in an effect, so the last session's query never paints.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setQuery("");
      setAdded(new Set());
      setAddError(null);
    }
  }

  // Debounced search against our proxy.
  const q = query.trim();
  const search = useDebouncedSearch(
    open && q.length >= 2 ? `${section.mediaType}:${q}` : null,
    (_, signal) => searchTitles(section.mediaType, q, signal),
  );
  const results = search.value ?? [];
  const searching = search.loading;
  const notice = addError ?? search.error;

  async function handleAdd(r: SearchResult) {
    setAddingId(r.externalId);
    let detail = r;
    // Steam entries (numeric appids) gain genres, platforms and Metacritic on
    // add. IMDb-only entries (tt…) are console titles Steam doesn't carry.
    if (section.mediaType === "game" && /^\d+$/.test(r.externalId)) {
      try {
        const res = await fetch(`/api/detail?type=game&id=${r.externalId}`);
        if (res.ok) {
          const data = await res.json();
          detail = { ...r, ...data.result, externalId: r.externalId };
        }
      } catch {
        // Fall back to the bare search result.
      }
    }

    const { error } = await onAdd({
      mediaType: section.mediaType,
      externalId: detail.externalId,
      title: detail.title,
      coverUrl: detail.coverUrl,
      releaseYear: detail.year,
      genres: detail.genres,
      meta: detail.meta,
    });
    setAddingId(null);
    if (!error || error === "duplicate") {
      setAdded((prev) => new Set(prev).add(r.externalId));
    } else {
      setAddError(error);
    }
  }

  return (
    <Modal open={open} onClose={onClose} sheet>
      <SearchSheetBar
        name={`Add ${section.singular}`}
        onClose={onClose}
        closeLabel="Done"
        searching={searching}
        autoFocus
        value={query}
        onValueChange={(v) => {
          setQuery(v);
          setAddError(null);
        }}
        onKeyDown={(e) => {
          // Enter adds the top result that isn't already in the library.
          if (e.key === "Enter" && results.length > 0) {
            const first = results.find(
              (r) => !existingIds.has(r.externalId) && !added.has(r.externalId),
            );
            if (first) handleAdd(first);
          }
        }}
        placeholder={section.searchPlaceholder}
        aria-label={section.searchPlaceholder}
      />

      <div className="px-4 pb-6 pt-1">
        {notice && (
          <Notice kind="error" className="mb-3">
            {notice}
          </Notice>
        )}
        {!notice && results.length === 0 && searching && <ResultRowsLoading />}
        {!notice && results.length === 0 && !searching && (
          <p className="type-secondary text-pretty px-4 py-10 text-center">
            {query.trim().length < 2
              ? `Start typing — results come from ${section.source} with covers and details filled in. Press Enter to add the top match.`
              : "No results found."}
          </p>
        )}
        {results.length > 0 && (
          <ul className="list-group">
            {results.map((r) => (
              <ResultRow
                key={r.externalId}
                coverUrl={r.coverUrl}
                title={r.title}
                detail={[
                  r.year,
                  r.genres.join(", "),
                  r.meta.metacritic ? `Metacritic ${r.meta.metacritic}` : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
                added={existingIds.has(r.externalId) || added.has(r.externalId)}
                adding={addingId === r.externalId}
                onAdd={() => handleAdd(r)}
              />
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}
