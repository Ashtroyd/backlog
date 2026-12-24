"use client";

import { useState } from "react";
import { statusLabelFor, startedLabelFor } from "@/lib/sections";
import { hasShareableTake, itemChips } from "@/lib/chips";
import { formatDate } from "@/lib/format";
import type { BacklogItem, Profile } from "@/lib/types";
import { Modal } from "@/components/Modal";
import { StarRating } from "@/components/StarRating";
import { Avatar } from "@/components/Avatar";
import { CommentThread } from "@/components/CommentThread";
import { SheetBar } from "@/components/ui/SheetBar";
import { ListGroup, ListRow } from "@/components/ui/List";
import { TitleSheetHead } from "./parts";

type Shown = { item: BacklogItem; mine: BacklogItem | null; profile: Profile };

/** Read-only view of one of a friend's items: their status, rating, review. */
export function FriendItemModal({
  item: openItem,
  profile: openProfile,
  mine: openMine,
  onClose,
}: {
  item: BacklogItem | null;
  profile: Profile;
  mine: BacklogItem | null;
  onClose: () => void;
}) {
  // Keep the last item on screen while the sheet animates closed.
  const [last, setLast] = useState<Shown | null>(null);
  if (openItem && (last?.item !== openItem || last.mine !== openMine || last.profile !== openProfile)) {
    setLast({ item: openItem, mine: openMine, profile: openProfile });
  }
  const shown = openItem ? { item: openItem, mine: openMine, profile: openProfile } : last;

  return (
    <Modal open={Boolean(openItem)} onClose={onClose} wide sheet>
      {shown && <Take {...shown} onClose={onClose} />}
    </Modal>
  );
}

function Take({ item, mine, profile, onClose }: Shown & { onClose: () => void }) {
  return (
    <div>
      <SheetBar floating onClose={onClose} />
      <div className="space-y-6 px-4 pb-8 lg:px-6">
        <TitleSheetHead
          title={item.title}
          coverUrl={item.cover_url}
          lines={[
            [item.release_year, item.genres.join(", ")].filter(Boolean).join(" · "),
            itemChips(item).join(" · "),
          ]}
        />

        <ListGroup
          heading={
            <>
              <Avatar profile={profile} size={24} />
              <span className="min-w-0 break-words">{profile.display_name}&apos;s take</span>
            </>
          }
          footnote={mine && <>In your library — {statusLabelFor(mine.status, mine.media_type)}</>}
        >
          <ListRow
            title="Status"
            trailing={<span className="text-muted">{statusLabelFor(item.status, item.media_type)}</span>}
          />
          {item.started_at && (
            <ListRow
              title={startedLabelFor(item.media_type)}
              trailing={<span className="text-muted">{formatDate(item.started_at)}</span>}
            />
          )}
          {item.rating != null && (
            <ListRow title="Rating" trailing={<StarRating value={item.rating} size={18} />} />
          )}
          {item.review ? (
            <div className="list-row block py-3">
              <p className="whitespace-pre-wrap break-words text-body">{item.review}</p>
            </div>
          ) : item.current_thoughts ? (
            <div className="list-row block py-3">
              <p className="type-footnote font-semibold">Current thoughts</p>
              <p className="mt-1 whitespace-pre-wrap break-words text-body">{item.current_thoughts}</p>
            </div>
          ) : (
            item.status === "completed" && (
              <div className="list-row text-muted">No review written.</div>
            )
          )}
        </ListGroup>

        {hasShareableTake(item) && (
          <CommentThread itemId={item.id} ownerId={profile.id} onClose={onClose} />
        )}

        <ListGroup>
          <ListRow
            href={`/friends/${profile.username}`}
            title={<>View {profile.display_name}&apos;s backlog</>}
            opens
          />
        </ListGroup>
      </div>
    </div>
  );
}
