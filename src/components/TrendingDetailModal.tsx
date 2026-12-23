"use client";

import { useEffect, useState } from "react";
import type { Section } from "@/lib/sections";
import type { SearchResult } from "@/lib/types";
import { Modal, SheetDragArea } from "./Modal";
import { CoverImage } from "./CoverImage";
import { CheckIcon, PlusIcon, SpinnerIcon } from "./icons";
import { SheetBar } from "./ui/SheetBar";

type Detail = { id: string; description: string | null; facts: string[] };

/** What a trending title is, before you commit to adding it. */
export function TrendingDetailModal({
  result,
  section,
  alreadyAdded,
  onClose,
  onAdd,
}: {
  result: SearchResult | null;
  section: Section | null;
  alreadyAdded: boolean;
  onClose: () => void;
  onAdd: (r: SearchResult) => Promise<{ error: string | null }>;
}) {
  const [snapshot, setSnapshot] = useState<{ result: SearchResult; section: Section } | null>(null);
  const [adding, setAdding] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);

  // Keep the last title on screen while the sheet animates closed.
  const [prev, setPrev] = useState({ result, section });
  if (result !== prev.result || section !== prev.section) {
    setPrev({ result, section });
    if (result && section) {
      setSnapshot({ result, section });
      setAdding(false);
      setNote(null);
    }
  }

  // Tagged by id, same as the trending list's own load state — a response
  // for a title the user has since navigated away from is just ignored.
  useEffect(() => {
    if (!result || !section) return;
    let alive = true;
    fetch(`/api/trending/detail?type=${section.mediaType}&id=${encodeURIComponent(result.externalId)}`)
      .then((res) => res.json())
      .then((data) => {
        if (alive) {
          setDetail({ id: result.externalId, description: data.detail?.description ?? null, facts: data.detail?.facts ?? [] });
        }
      })
      .catch(() => {
        if (alive) setDetail({ id: result.externalId, description: null, facts: [] });
      });
    return () => {
      alive = false;
    };
  }, [result, section]);

  const current = result && section ? { result, section } : snapshot;
  if (!current) return null;
  const { result: r, section: s } = current;
  const loadedDetail = detail?.id === r.externalId ? detail : null;

  async function handleAdd() {
    setAdding(true);
    setNote(null);
    const { error } = await onAdd(r);
    setAdding(false);
    if (error && error !== "duplicate") setNote(error);
  }

  return (
    <Modal open={Boolean(result)} onClose={onClose} wide sheet>
      <SheetBar floating onClose={onClose} />
      <div className="px-4 pb-8 pt-5 sm:px-7 sm:pt-16">
        <div className="sm:grid sm:grid-cols-[9rem_minmax(0,1fr)] sm:grid-rows-[1fr_auto] sm:gap-x-6">
          <SheetDragArea className="flex justify-center sm:row-span-2">
            <div className="relative h-52.5 w-35 shrink-0 overflow-hidden rounded-poster-lg shadow-hero sm:h-54 sm:w-36">
              <CoverImage src={r.coverUrl} title={r.title} sizes="144px" />
            </div>
          </SheetDragArea>
          <SheetDragArea className="pt-4 text-center sm:self-end sm:pt-0 sm:text-left">
            <h2 className="type-title text-ink [overflow-wrap:anywhere]">{r.title}</h2>
            <p className="mt-1 text-subhead leading-5 text-muted">{s.label} · trending</p>
            <p className="text-subhead leading-5 text-muted">
              {[r.year, r.genres.join(", ")].filter(Boolean).join(" · ")}
            </p>
          </SheetDragArea>
          <div className="pt-5 sm:flex sm:items-center sm:gap-3 sm:pt-4">
            <button
              type="button"
              onClick={handleAdd}
              disabled={adding || alreadyAdded}
              className={`btn btn-large w-full sm:w-65 ${
                alreadyAdded ? "disabled:bg-transparent disabled:text-done disabled:opacity-100" : "btn-prominent"
              }`}
            >
              {alreadyAdded ? (
                <>
                  <CheckIcon className="h-5 w-5" /> Added
                </>
              ) : adding ? (
                <>
                  <SpinnerIcon className="h-5 w-5 animate-spin" /> Adding…
                </>
              ) : (
                <>
                  <PlusIcon className="h-5 w-5" /> Add to backlog
                </>
              )}
            </button>
            {note ? (
              <p role="alert" className="mt-2 text-center text-footnote text-danger sm:mt-0 sm:text-left">{note}</p>
            ) : (
              <p className="type-footnote mt-2 text-center sm:mt-0 sm:text-left">Adds to your {s.singular} backlog.</p>
            )}
          </div>
        </div>

        {!loadedDetail && (
          <div aria-hidden className="mt-6 space-y-2 motion-safe:animate-pulse">
            <div className="h-3.5 w-full rounded bg-fill" />
            <div className="h-3.5 w-full rounded bg-fill" />
            <div className="h-3.5 w-2/3 rounded bg-fill" />
          </div>
        )}
        {loadedDetail?.description && (
          <p className="mt-6 text-subhead leading-5 text-body">{loadedDetail.description}</p>
        )}
        {loadedDetail && loadedDetail.facts.length > 0 && (
          <p className={`text-subhead leading-5 text-muted ${loadedDetail.description ? "mt-3" : "mt-6"}`}>
            {loadedDetail.facts.join(" · ")}
          </p>
        )}
      </div>
    </Modal>
  );
}
