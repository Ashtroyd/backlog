"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/lib/backlog-store";
import { fetchItemById } from "@/lib/social";
import { statusLabelFor } from "@/lib/sections";
import type { BacklogItem } from "@/lib/types";
import { CoverImage } from "./CoverImage";
import { Modal, SheetDragArea } from "./Modal";
import { StarRating } from "./StarRating";
import { CommentThread } from "./CommentThread";
import { SheetBar } from "./ui/SheetBar";

/** Standalone pop-up for a review's comment thread (opened from a notification). */
export function ReviewCommentsModal({
  itemId,
  onClose,
}: {
  itemId: string | null;
  onClose: () => void;
}) {
  const { session } = useAuth();
  const myId = session?.user?.id ?? null;
  // Tagged with its id so a different review shows the spinner, not the
  // last one; on close (id → null) the last item stays up while the sheet
  // animates away.
  const [loaded, setLoaded] = useState<{ id: string; item: BacklogItem | null } | null>(
    null,
  );
  const item = loaded && (itemId === null || loaded.id === itemId) ? loaded.item : null;

  useEffect(() => {
    if (!itemId) return;
    let alive = true;
    fetchItemById(itemId)
      .then((it) => alive && setLoaded({ id: itemId, item: it }))
      .catch(() => alive && setLoaded({ id: itemId, item: null }));
    return () => {
      alive = false;
    };
  }, [itemId]);

  return (
    <Modal open={Boolean(itemId)} onClose={onClose} wide sheet>
      <SheetBar floating onClose={onClose} />
      <div className="px-4 pb-8 pt-5 sm:px-7 sm:pt-16">
        {item ? (
          <>
            <SheetDragArea className="flex flex-col items-center gap-4 text-center sm:flex-row sm:items-end sm:gap-5 sm:text-left">
              <div className="relative h-36 w-24 shrink-0 overflow-hidden rounded-poster shadow-hero">
                <CoverImage src={item.cover_url} title={item.title} sizes="96px" />
              </div>
              <div className="min-w-0 sm:flex-1">
                <h2 className="type-title text-ink">{item.title}</h2>
                <p className="mt-1 text-subhead leading-5 text-muted">
                  {statusLabelFor(item.status, item.media_type)}
                </p>
                {item.rating != null && (
                  <div className="mt-2 flex justify-center sm:justify-start">
                    <StarRating value={item.rating} size={16} />
                  </div>
                )}
              </div>
            </SheetDragArea>
            {item.review && (
              <p className="type-body mt-5 whitespace-pre-wrap break-words text-body">{item.review}</p>
            )}
            <div className="mt-6">
              <CommentThread itemId={item.id} ownerId={myId ?? ""} onClose={onClose} />
            </div>
          </>
        ) : (
          <div role="status" className="flex flex-col items-center gap-4 motion-safe:animate-pulse sm:flex-row sm:items-end sm:gap-5">
            <span className="sr-only">Loading…</span>
            <div className="h-36 w-24 shrink-0 rounded-poster bg-fill" />
            <div className="h-7 w-48 rounded bg-fill" />
          </div>
        )}
      </div>
    </Modal>
  );
}
