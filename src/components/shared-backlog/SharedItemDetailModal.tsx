"use client";

import { useState } from "react";
import Link from "next/link";
import { SECTION_BY_MEDIA } from "@/lib/sections";
import {
  removeSharedItem,
  updateSharedStatus,
  type SharedEntry,
  type SharedStatus,
} from "@/lib/shared-backlog";
import { Modal } from "@/components/Modal";
import { Avatar } from "@/components/Avatar";
import { useConfirm } from "@/components/ConfirmDialog";
import { ChevronRightIcon } from "@/components/icons";
import { SheetBar } from "@/components/ui/SheetBar";
import { ListGroup, ListRow } from "@/components/ui/List";
import { Segmented } from "@/components/ui/Controls";
import { TitleSheetHead } from "../friends/parts";

export function SharedItemDetailModal({
  entry,
  onClose,
  onChanged,
}: {
  entry: SharedEntry | null;
  onClose: () => void;
  onChanged: () => void;
}) {
  const confirm = useConfirm();
  const [snapshot, setSnapshot] = useState<SharedEntry | null>(entry);
  const [status, setStatus] = useState<SharedStatus>("planned");
  const [busy, setBusy] = useState(false);

  // Keep the last entry on screen while the sheet animates closed.
  const [prevEntry, setPrevEntry] = useState(entry);
  if (entry !== prevEntry) {
    setPrevEntry(entry);
    if (entry) {
      setSnapshot(entry);
      setStatus(entry.item.status);
    }
  }

  const current = entry ?? snapshot;

  async function setStatusAndSave(next: SharedStatus) {
    if (!current) return;
    setStatus(next);
    setBusy(true);
    const err = await updateSharedStatus(current.item.id, next);
    setBusy(false);
    if (!err) onChanged();
  }

  async function handleRemove() {
    if (!current) return;
    const ok = await confirm({
      title: `Remove ${current.item.title}?`,
      message: "It comes off the shared backlog with this friend.",
      confirmLabel: "Remove",
      danger: true,
    });
    if (!ok) return;
    const err = await removeSharedItem(current.item.id);
    if (!err) {
      onChanged();
      onClose();
    }
  }

  return (
    <Modal open={Boolean(entry)} onClose={onClose} wide sheet>
      {current && (
        <div>
          <SheetBar floating onClose={onClose} />
          <div className="space-y-6 px-4 pb-8 lg:px-6">
            <TitleSheetHead
              title={current.item.title}
              coverUrl={current.item.cover_url}
              lines={[
                `${SECTION_BY_MEDIA[current.item.media_type].label} · shared`,
                [current.item.release_year, current.item.genres.join(", ")]
                  .filter(Boolean)
                  .join(" · "),
              ]}
            />

            <ListGroup>
              <Link href={`/friends/${current.friend.username}`} onClick={onClose} className="list-row">
                <span className="shrink-0">Planned with</span>
                <span className="flex min-w-0 flex-1 items-center justify-end gap-2 text-muted">
                  <Avatar profile={current.friend} size={28} />
                  <span className="truncate">{current.friend.display_name}</span>
                </span>
                <ChevronRightIcon aria-hidden className="-mr-1 h-4 w-4 shrink-0 text-muted/75" />
              </Link>
              <div className="list-row flex-wrap justify-between gap-y-2 py-2.5">
                <span>Status</span>
                <fieldset disabled={busy} className="w-64 min-w-0 max-w-full">
                  <Segmented
                    label="Status"
                    role="pressed"
                    options={[
                      { value: "planned", label: "Planned" },
                      {
                        value: "completed",
                        label:
                          current.item.media_type === "game" ? "Played together" : "Watched together",
                      },
                    ]}
                    value={status}
                    onChange={setStatusAndSave}
                  />
                </fieldset>
              </div>
            </ListGroup>

            <ListGroup>
              <ListRow onClick={handleRemove} title="Remove" className="text-center text-danger" />
            </ListGroup>
          </div>
        </div>
      )}
    </Modal>
  );
}
