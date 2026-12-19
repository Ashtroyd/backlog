"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/lib/backlog-store";
import { fetchConnections, type Connection } from "@/lib/social";
import { sendMessage, sharedItemFrom } from "@/lib/messages";
import type { BacklogItem } from "@/lib/types";
import { Modal } from "./Modal";
import { Avatar } from "./Avatar";
import { CheckIcon, SendIcon, SpinnerIcon } from "./icons";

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
        <div className="p-5">
          <h2 className="font-display text-lg font-semibold text-ink">
            Recommend <span className="text-accent">{current.title}</span>
          </h2>
          <p className="mt-0.5 text-sm text-muted">Send it to a friend as a message.</p>

          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={2}
            placeholder="Add a note (optional)…"
            aria-label="Add a note (optional)"
            className="mt-4 w-full resize-none rounded-[10px] border border-transparent bg-ivory px-3.5 py-2.5 text-subhead leading-relaxed text-ink placeholder:text-muted transition-colors focus:border-accent/40"
          />

          <div className="mt-4 max-h-[45vh] overflow-y-auto">
            {friends === null ? (
              <div className="flex justify-center py-8">
                <SpinnerIcon className="h-5 w-5 animate-spin text-muted" />
              </div>
            ) : friends.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted">
                Add some friends to recommend titles to them.
              </p>
            ) : (
              <ul className="space-y-1">
                {friends.map((f) => {
                  const sent = sentTo.has(f.profile.id);
                  return (
                    <li key={f.friendshipId} className="flex items-center gap-3 px-1 py-1.5">
                      <Avatar profile={f.profile} size={38} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-ink">
                          {f.profile.display_name}
                        </p>
                        <p className="truncate text-xs text-muted">@{f.profile.username}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => share(f)}
                        disabled={sent || busyId === f.profile.id}
                        className={`flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-footnote font-medium transition-colors ${
                          sent
                            ? "bg-sage-soft text-sage"
                            : "bg-accent-fill text-white hover:bg-accent-fill-hover"
                        }`}
                      >
                        {busyId === f.profile.id ? (
                          <SpinnerIcon className="h-3.5 w-3.5 animate-spin" />
                        ) : sent ? (
                          <>
                            <CheckIcon className="h-3.5 w-3.5" /> Sent
                          </>
                        ) : (
                          <>
                            <SendIcon className="h-3.5 w-3.5" /> Send
                          </>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
