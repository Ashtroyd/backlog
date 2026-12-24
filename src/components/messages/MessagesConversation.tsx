"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/backlog-store";
import { fetchFriendByUsername, type FriendView } from "@/lib/social";
import { EmptyState } from "@/components/ui/Feedback";
import { ChatBar } from "./ChatBar";
import { ChatShapes, MessageThread } from "./MessageThread";

export default function MessagesConversation({ username }: { username: string }) {
  const { session } = useAuth();
  const myId = session?.user?.id ?? null;
  const [view, setView] = useState<FriendView | null | "missing">(null);

  useEffect(() => {
    if (!myId) return;
    fetchFriendByUsername(username, myId)
      .then((v) => setView(v ?? "missing"))
      .catch(() => setView("missing"));
  }, [myId, username]);

  if (view === null) {
    return (
      <div>
        <ChatBar />
        <div className="max-w-[45rem] pt-3">
          <ChatShapes />
        </div>
      </div>
    );
  }

  if (view === "missing" || view.relation === "self") {
    return (
      <EmptyState
        as="h1"
        title={view === "missing" ? "No such handle" : "That's you"}
        action={
          <Link href="/messages" className="btn">
            Back to messages
          </Link>
        }
      />
    );
  }

  if (view.relation !== "friends") {
    return (
      <div>
        <ChatBar />
        <p className="type-secondary mx-auto max-w-sm text-pretty px-4 py-16 text-center">
          You can only message friends. Become friends with{" "}
          {view.profile.display_name} first.
        </p>
      </div>
    );
  }

  return <MessageThread friend={view.profile} />;
}
