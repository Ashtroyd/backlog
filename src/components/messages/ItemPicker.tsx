"use client";

import { useEffect, useState } from "react";
import { fetchUserItems } from "@/lib/social";
import { sharedItemFrom, type SharedItem } from "@/lib/messages";
import { SECTION_BY_MEDIA } from "@/lib/sections";
import type { BacklogItem } from "@/lib/types";
import { Modal } from "@/components/Modal";
import { CoverImage } from "@/components/CoverImage";
import { XIcon } from "@/components/icons";
import { SearchField } from "@/components/ui/Controls";
import { ListGroup, ListRow } from "@/components/ui/List";
import { PosterRowShapes, SheetFieldBar } from "../friends/parts";

/** Pick one of your own titles to send as a recommendation card. */
export function ItemPicker({
  open,
  myId,
  onClose,
  onPick,
}: {
  open: boolean;
  myId: string | null;
  onClose: () => void;
  onPick: (item: SharedItem) => void;
}) {
  const [items, setItems] = useState<BacklogItem[] | null>(null);
  const [query, setQuery] = useState("");

  // Each opening starts fresh and refetches.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setItems(null);
      setQuery("");
    }
  }

  useEffect(() => {
    if (!open || !myId) return;
    let alive = true;
    fetchUserItems(myId)
      .then((rows) => alive && setItems(rows))
      .catch(() => alive && setItems([]));
    return () => {
      alive = false;
    };
  }, [open, myId]);

  const filtered = (items ?? []).filter((i) =>
    i.title.toLowerCase().includes(query.trim().toLowerCase()),
  );

  return (
    <Modal open={open} onClose={onClose} sheet>
      <div>
        <h2 className="sr-only">Recommend a title from your library</h2>
        <SheetFieldBar
          button={
            <button type="button" onClick={onClose} aria-label="Close" className="btn-round">
              <XIcon aria-hidden />
            </button>
          }
        >
          <SearchField
            autoFocus
            value={query}
            onValueChange={setQuery}
            placeholder="Recommend a title from your library…"
            aria-label="Recommend a title from your library"
            className="[&>input]:text-ellipsis"
          />
        </SheetFieldBar>
        <div className="px-4 pb-8 pt-3 lg:px-6">
          {items === null ? (
            <PosterRowShapes count={5} />
          ) : filtered.length === 0 ? (
            <p className="type-secondary py-10 text-center">
              {items.length === 0
                ? "Your library is empty — add some titles first."
                : "No matches."}
            </p>
          ) : (
            <ListGroup as="ul">
              {filtered.map((item) => (
                <li key={item.id}>
                  <ListRow
                    onClick={() => {
                      onPick(sharedItemFrom(item));
                      onClose();
                    }}
                    poster={<CoverImage src={item.cover_url} title={item.title} sizes="40px" />}
                    title={item.title}
                    detail={`${SECTION_BY_MEDIA[item.media_type].label}${
                      item.release_year ? ` · ${item.release_year}` : ""
                    }`}
                  />
                </li>
              ))}
            </ListGroup>
          )}
        </div>
      </div>
    </Modal>
  );
}
