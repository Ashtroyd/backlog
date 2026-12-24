"use client";

import { useState } from "react";
import { addItemToLibrary } from "@/lib/backlog-store";
import { SECTION_BY_MEDIA } from "@/lib/sections";
import { itemChips } from "@/lib/chips";
import type { Recommendation } from "@/lib/social";
import { Modal } from "@/components/Modal";
import { StarRating } from "@/components/StarRating";
import { CheckIcon, PlusIcon, SpinnerIcon } from "@/components/icons";
import { SheetBar } from "@/components/ui/SheetBar";
import { ListGroup } from "@/components/ui/List";
import { PersonRow, TitleSheetHead } from "./parts";

/**
 * A friend recommendation: shows what the title is, who rates it highly, and
 * lets you drop it straight into your own backlog.
 */
export function RecommendationModal({
  rec,
  onClose,
  onAdded,
}: {
  rec: Recommendation | null;
  onClose: () => void;
  onAdded: (key: string) => void;
}) {
  const [snapshot, setSnapshot] = useState<Recommendation | null>(rec);
  const [adding, setAdding] = useState(false);
  const [done, setDone] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  // A new recommendation starts fresh; the snapshot keeps the last one on
  // screen while the sheet animates closed.
  const [prevRec, setPrevRec] = useState(rec);
  if (rec !== prevRec) {
    setPrevRec(rec);
    if (rec) {
      setSnapshot(rec);
      setAdding(false);
      setDone(false);
      setNote(null);
    }
  }

  const current = rec ?? snapshot;
  if (!current) return null;

  const { item } = current;
  const section = SECTION_BY_MEDIA[item.media_type];
  const chips = itemChips(item);
  const key = `${item.media_type}:${item.external_id}`;

  async function handleAdd() {
    setAdding(true);
    setNote(null);
    const { error } = await addItemToLibrary({
      mediaType: item.media_type,
      externalId: item.external_id,
      title: item.title,
      coverUrl: item.cover_url,
      releaseYear: item.release_year,
      genres: item.genres,
      meta: item.meta,
    });
    setAdding(false);
    if (!error || error === "duplicate") {
      setDone(true);
      setTimeout(() => onAdded(key), 700);
    } else {
      setNote(error);
    }
  }

  return (
    <Modal open={Boolean(rec)} onClose={onClose} wide sheet>
      <div>
        <SheetBar floating onClose={onClose} />
        <div className="space-y-6 px-4 pb-8 lg:px-6">
          <TitleSheetHead
            title={item.title}
            coverUrl={item.cover_url}
            lines={[
              `${section.label} · recommended`,
              [item.release_year, item.genres.join(", ")].filter(Boolean).join(" · "),
              chips.join(" · "),
            ]}
          >
            <button
              type="button"
              onClick={handleAdd}
              disabled={adding || done}
              className={`btn btn-large mt-4 w-full disabled:opacity-100 sm:w-64 ${
                done ? "bg-transparent text-done" : "btn-prominent"
              }`}
            >
              {done ? (
                <>
                  <CheckIcon aria-hidden className="h-[1.125rem] w-[1.125rem]" /> Added
                </>
              ) : adding ? (
                <>
                  <SpinnerIcon aria-hidden className="h-[1.125rem] w-[1.125rem] animate-spin" /> Adding…
                </>
              ) : (
                <>
                  <PlusIcon aria-hidden className="h-[1.125rem] w-[1.125rem]" /> Add to backlog
                </>
              )}
            </button>
            {note ? (
              <p role="alert" className="type-footnote mt-2 text-danger">{note}</p>
            ) : (
              <p className="type-footnote mt-2">Adds to your {section.singular} backlog.</p>
            )}
          </TitleSheetHead>

          <ListGroup heading="Recommended by" as="ul">
            {current.raters.map((r) => (
              <li key={r.profile.id}>
                <PersonRow
                  profile={r.profile}
                  size={32}
                  href={`/friends/${r.profile.username}`}
                  onNavigate={onClose}
                  detail={r.rating != null && <StarRating value={r.rating} size={13} />}
                />
              </li>
            ))}
          </ListGroup>
        </div>
      </div>
    </Modal>
  );
}
