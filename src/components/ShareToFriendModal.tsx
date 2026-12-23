"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/lib/backlog-store";
import { fetchConnections, type Connection } from "@/lib/social";
import { sendMessage, sharedItemFrom } from "@/lib/messages";
import type { BacklogItem } from "@/lib/types";
import { Modal } from "./Modal";
import { PersonRow, RowButton, RowShapes } from "./friends/parts";
import { SendIcon } from "./icons";
import { ListGroup } from "./ui/List";
import { SheetBar } from "./ui/SheetBar";

/** Recommend an item to a friend as a direct message. */
export function ShareToFriendModal({
  item,
  onClose,
}: {
  item: BacklogItem | null;
  onClose: () => void;
}) {
  const { session } = useAuth();
  const myId = session?.user?.id ?? null;
  const [snapshot, setSnapshot] = useState<BacklogItem | null>(item);
  const [friends, setFriends] = useState<Connection[] | null>(null);
  const [note, setNote] = useState("");
  const [sentTo, setSentTo] = useState<Set<string>>(new Set());
  const [busyId, setBusyId] = useState<string | null>(null);

  // A new item starts fresh; the snapshot keeps the last one on screen
  // while the sheet animates closed.
  const [prevItem, setPrevItem] = useState(item);
  if (item !== prevItem) {
    setPrevItem(item);
    if (item) {
      setSnapshot(item);
      setNote("");
      setSentTo(new Set());
      setFriends(null);
    }
  }

  useEffect(() => {
    if (!item || !myId) return;
    let alive = true;
    fetchConnections(myId)
      .then((c) => alive && setFriends(c.friends))
      .catch(() => alive && setFriends([]));
    return () => {
      alive = false;
    };
  }, [item, myId]);

  const current = item ?? snapshot;

  async function share(f: Connection) {
    if (!current || !myId) return;
    setBusyId(f.profile.id);
    const { error } = await sendMessage(myId, f.profile.id, {
      body: note,
      sharedItem: sharedItemFrom(current),
    });
    setBusyId(null);
    if (!error) setSentTo((prev) => new Set(prev).add(f.profile.id));
  }

  return (
    <Modal open={Boolean(item)} onClose={onClose} sheet>
      {current && (
        <>
          <SheetBar title={`Recommend ${current.title}`} onClose={onClose} />
          <div className="px-4 pb-6 lg:px-6">
            <p className="type-footnote px-4 pb-4 text-center">Send it to a friend as a message.</p>

            <ListGroup>
              <div className="form-text">
                <textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  rows={2}
                  placeholder="Add a note (optional)…"
                  aria-label="Add a note (optional)"
                  className="form-area min-h-0"
                />
              </div>
            </ListGroup>

            {friends === null ? (
              <div className="mt-6"><RowShapes count={3} size={40} /></div>
            ) : friends.length === 0 ? (
              <p className="type-secondary py-10 text-center">
                Add some friends to recommend titles to them.
              </p>
            ) : (
              <ListGroup as="ul" label="Friends" className="mt-6">
                {friends.map((f) => {
                  const sent = sentTo.has(f.profile.id);
                  const busy = busyId === f.profile.id;
                  return (
                    <li key={f.friendshipId}>
                      <PersonRow
                        profile={f.profile}
                        trailing={
                          <RowButton onClick={() => share(f)} done={sent} busy={busy} disabled={sent || busy}>
                            {!sent && <SendIcon aria-hidden />}
                            {sent ? "Sent" : "Send"}
                          </RowButton>
                        }
                      />
                    </li>
                  );
                })}
              </ListGroup>
            )}
          </div>
        </>
      )}
    </Modal>
  );
}
