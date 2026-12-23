"use client";

import { useState } from "react";
import { SECTION_BY_MEDIA } from "@/lib/sections";
import { saveTopPicks, type TopPick } from "@/lib/top-picks";
import { toast } from "@/lib/toast-bus";
import type { BacklogItem } from "@/lib/types";
import { Modal } from "./Modal";
import { CoverImage } from "./CoverImage";
import { PlusIcon, SpinnerIcon, XIcon } from "./icons";
import { SearchField } from "./ui/Controls";
import { ListGroup } from "./ui/List";
import { SheetBar } from "./ui/SheetBar";
import { RowButton, TitleRow } from "./friends/parts";

/** Lets the user hand-pick up to 5 titles from their own library to feature on the homescreen this month. */
export function TopPicksPicker({
  open,
  items,
  initial,
  userId,
  month,
  onClose,
  onSaved,
}: {
  open: boolean;
  /** The user's whole library, across all media types. */
  items: BacklogItem[];
  initial: TopPick[];
  userId: string;
  month: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [selected, setSelected] = useState<BacklogItem[]>([]);
  const [query, setQuery] = useState("");
  const [saving, setSaving] = useState(false);

  // Fresh slate every time the dialog opens, seeded from the current picks.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setSelected(initial.map((p) => p.item));
      setQuery("");
    }
  }

  function toggle(item: BacklogItem) {
    setSelected((prev) => {
      if (prev.some((i) => i.id === item.id)) return prev.filter((i) => i.id !== item.id);
      if (prev.length >= 5) return prev;
      return [...prev, item];
    });
  }

  async function handleSave() {
    setSaving(true);
    const { error } = await saveTopPicks(userId, month, selected.map((i) => i.id));
    setSaving(false);
    if (error) {
      toast("error", "Couldn't save your picks — check your connection.");
      return;
    }
    toast("success", "Top picks updated.");
    onSaved();
  }

  const q = query.trim().toLowerCase();
  const visible = items.filter((i) => !q || i.title.toLowerCase().includes(q));

  return (
    <Modal open={open} onClose={onClose} sheet>
      <div className="flex min-h-full flex-col">
        <SheetBar title={<>This month&apos;s top picks</>} onClose={onClose} />

        <div className="flex-1 space-y-4 px-4 pb-6 lg:px-6">
          <p className="type-footnote px-4 text-center">
            Choose up to 5 — any mix of games, movies, series, anime.
          </p>

          <div className="grid grid-cols-5 gap-2">
            {Array.from({ length: 5 }, (_, i) => selected[i]).map((item, i) =>
              item ? (
                <div key={item.id} className="relative">
                  <div className="relative aspect-[2/3] overflow-hidden rounded-thumb bg-fill shadow-poster">
                    <CoverImage src={item.cover_url} title={item.title} sizes="100px" />
                  </div>
                  <button
                    type="button"
                    onClick={() => toggle(item)}
                    aria-label={`Remove ${item.title}`}
                    className="absolute right-1 top-1 flex h-[1.375rem] w-[1.375rem] cursor-pointer items-center justify-center rounded-full bg-black/65 text-white after:absolute after:-inset-[11px] active:opacity-65"
                  >
                    <XIcon aria-hidden className="h-3 w-3" strokeWidth={2.5} />
                  </button>
                </div>
              ) : (
                <div
                  key={i}
                  className="flex aspect-[2/3] items-center justify-center rounded-thumb bg-fill text-subhead text-muted"
                >
                  {i + 1}
                </div>
              ),
            )}
          </div>

          <SearchField
            autoFocus
            value={query}
            onValueChange={setQuery}
            placeholder="Search your library…"
            aria-label="Search your library"
          />

          {visible.length === 0 ? (
            <p className="type-secondary py-10 text-center">
              {items.length === 0 ? "Add some titles to your library first." : "No matches."}
            </p>
          ) : (
            <ListGroup as="ul">
              {visible.map((item) => {
                const chosen = selected.some((i) => i.id === item.id);
                const full = !chosen && selected.length >= 5;
                return (
                  <li key={item.id}>
                    <TitleRow
                      title={item.title}
                      coverUrl={item.cover_url}
                      dim={full}
                      detail={`${SECTION_BY_MEDIA[item.media_type].label}${
                        item.release_year ? ` · ${item.release_year}` : ""
                      }`}
                      trailing={
                        <RowButton onClick={() => toggle(item)} disabled={full} done={chosen}>
                          {chosen ? (
                            "Chosen"
                          ) : (
                            <>
                              <PlusIcon aria-hidden /> Choose
                            </>
                          )}
                        </RowButton>
                      }
                    />
                  </li>
                );
              })}
            </ListGroup>
          )}
        </div>

        <div className="sticky bottom-0 z-10 -mb-[env(safe-area-inset-bottom)] flex items-center justify-between gap-3 border-t-[0.5px] border-line bg-(--glass-bar) px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-4 [backdrop-filter:var(--glass-blur)] lg:px-6">
          <span className="type-secondary tabular-nums">{selected.length} of 5 chosen</span>
          <button type="button" onClick={handleSave} disabled={saving} className="btn btn-prominent min-w-24">
            {saving ? <SpinnerIcon aria-hidden className="h-4 w-4 animate-spin" /> : null}
            Save
          </button>
        </div>
      </div>
    </Modal>
  );
}
