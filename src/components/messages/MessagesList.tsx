"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/backlog-store";
import { fetchConnections } from "@/lib/social";
import { fetchConversations, type Conversation } from "@/lib/messages";
import { timeAgo } from "@/lib/format";
import { Avatar } from "@/components/Avatar";
import { RowShapes } from "../friends/parts";
import { TITLE_DROPS } from "../page-title";
import { FriendsTabs } from "../FriendsTabs";

function preview(c: Conversation, myId: string): string {
  const m = c.lastMessage;
  if (!m) return "Say hello 👋";
  const mine = m.sender_id === myId ? "You: " : "";
  if (m.shared_item) return `${mine}Recommended ${m.shared_item.title}`;
  return `${mine}${m.body ?? ""}`;
}

export default function MessagesList() {
  const { session } = useAuth();
  const myId = session?.user?.id ?? null;
  const [convos, setConvos] = useState<Conversation[] | null>(null);

  useEffect(() => {
    if (!myId) return;
    let alive = true;
    fetchConnections(myId)
      .then((conns) => fetchConversations(myId, conns.friends))
      .then((c) => alive && setConvos(c));
    return () => {
      alive = false;
    };
  }, [myId]);

  return (
    <div className={TITLE_DROPS}>
      <FriendsTabs active="messages" />
      <h2 className="sr-only">Messages</h2>

      <div className="mt-4 lg:max-w-[41rem]">
        {convos === null ? (
          <RowShapes count={3} size={48} />
        ) : convos.length === 0 ? (
          <p className="type-secondary mx-auto max-w-sm text-pretty py-16 text-center">
            Add some friends first — you can message anyone you&apos;re friends with.{" "}
            <Link href="/friends" className="btn-plain inline font-medium">
              Find friends
            </Link>
          </p>
        ) : (
          <ul className="list-group">
            {convos.map((c) => (
              <li key={c.friend.id}>
                <Link
                  href={`/messages/${c.friend.username}`}
                  className="list-row min-h-18 [--inset:4.75rem] lg:min-h-16"
                >
                  <Avatar profile={c.friend} size={48} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="truncate font-semibold">{c.friend.display_name}</span>
                      {c.lastMessage && (
                        <span className="type-footnote shrink-0">
                          {timeAgo(c.lastMessage.created_at)}
                        </span>
                      )}
                    </span>
                    <span className="flex min-h-5 items-center justify-between gap-2">
                      <span
                        className={`type-secondary truncate ${c.unread > 0 ? "font-semibold text-ink" : ""}`}
                      >
                        {preview(c, myId!)}
                      </span>
                      {c.unread > 0 && (
                        <span className="badge h-5 min-w-5 shrink-0 rounded-full px-1.5">{c.unread}</span>
                      )}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
