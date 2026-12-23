"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/lib/backlog-store";
import {
  fetchThread,
  markThreadRead,
  sendMessage,
  type Message,
  type SharedItem,
} from "@/lib/messages";
import { timeAgo } from "@/lib/format";
import { supabase } from "@/lib/supabase";
import type { Profile } from "@/lib/types";
import { ChatBar } from "./ChatBar";
import { ItemPicker } from "./ItemPicker";
import { SharedItemCard } from "./SharedItemCard";
import { HeartIcon, SendIcon, SpinnerIcon } from "@/components/icons";

export function MessageThread({ friend }: { friend: Profile }) {
  const { session } = useAuth();
  const myId = session?.user?.id ?? null;

  const [messages, setMessages] = useState<Message[]>([]);
  const [ready, setReady] = useState(false);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const load = useCallback(() => {
    if (!myId) return;
    fetchThread(myId, friend.id).then((msgs) => {
      setMessages(msgs);
      setReady(true);
      markThreadRead(myId, friend.id);
    });
  }, [myId, friend.id]);

  // Load once, then listen for the friend's messages in realtime (needs the
  // 0007 realtime migration); a slow poll covers setups without it.
  useEffect(() => {
    load();
    const t = setInterval(load, 20000);
    if (!myId) return () => clearInterval(t);
    const channel = supabase
      .channel(`thread-${friend.id}-${myId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `recipient_id=eq.${myId}`,
        },
        (payload) => {
          if ((payload.new as Message).sender_id === friend.id) load();
        },
      )
      .subscribe();
    return () => {
      clearInterval(t);
      supabase.removeChannel(channel);
    };
  }, [load, myId, friend.id]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
  }, [messages.length]);

  async function send(sharedItem?: SharedItem) {
    if (!myId) return;
    if (!text.trim() && !sharedItem) return;
    setSending(true);
    const { message } = await sendMessage(myId, friend.id, {
      body: text,
      sharedItem: sharedItem ?? null,
    });
    setSending(false);
    if (message) {
      setMessages((prev) => [...prev, message]);
      setText("");
    }
  }

  return (
    <div>
      <ChatBar friend={friend} />
      {/* As tall as the space between the bars, so the composer rests at the bottom. */}
      <div className="flex min-h-[calc(100dvh-9.625rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] max-w-[45rem] flex-col lg:-mb-6 lg:min-h-[calc(100dvh-5rem)]">
        <div className="flex-1 space-y-3 pb-4 pt-3 lg:pt-6">
          {!ready ? (
            <ChatShapes />
          ) : messages.length === 0 ? (
            <p className="type-secondary pt-10 text-center">
              No messages yet. Say hi or share a recommendation.
            </p>
          ) : (
            messages.map((m) => {
              const mine = m.sender_id === myId;
              return (
                <div
                  key={m.id}
                  className={`flex flex-col gap-1.5 ${mine ? "items-end" : "items-start"}`}
                >
                  {m.body && (
                    <div
                      className={`type-body max-w-[min(78%,30rem)] whitespace-pre-wrap break-words rounded-[1.125rem] px-3.5 py-[0.5625rem] forced-colors:border ${
                        mine ? "bg-avatar text-white" : "bg-group text-ink"
                      }`}
                    >
                      {m.body}
                    </div>
                  )}
                  {m.shared_item && (
                    <SharedItemCard item={m.shared_item} mine={mine} />
                  )}
                  <span className="px-1 text-caption2 text-muted">
                    {timeAgo(m.created_at)}
                  </span>
                </div>
              );
            })
          )}
        </div>

        {/* Solid down to the screen's edge, so messages end above it. */}
        <div className="sticky bottom-[calc(6.125rem+env(safe-area-inset-bottom))] z-20 flex items-end gap-2 bg-page pt-2 after:absolute after:-z-10 after:-inset-x-(--gutter) after:top-full after:h-[calc(6.125rem+env(safe-area-inset-bottom))] after:bg-page lg:bottom-6 lg:after:h-6">
          <button
            type="button"
            onClick={() => setPickerOpen(true)}
            title="Share a recommendation"
            aria-label="Share a recommendation"
            className="btn-round"
          >
            <HeartIcon aria-hidden />
          </button>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={1}
            aria-label={`Message ${friend.display_name}`}
            placeholder={`Message ${friend.display_name}…`}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
            className="field max-h-32 flex-1 resize-none bg-group [field-sizing:content] placeholder:overflow-hidden placeholder:text-ellipsis placeholder:whitespace-nowrap"
          />
          <button
            type="button"
            onClick={() => send()}
            disabled={sending || !text.trim()}
            aria-label="Send message"
            // Orange only once there is something to send.
            className={`btn-round ${text.trim() ? "bg-accent-fill text-white hover:bg-accent-press" : "disabled:opacity-100 disabled:hover:bg-fill text-muted"}`}
          >
            {sending ? (
              <SpinnerIcon aria-hidden className="animate-spin" />
            ) : (
              <SendIcon aria-hidden />
            )}
          </button>
        </div>
      </div>
      <div ref={bottomRef} />

      <ItemPicker
        open={pickerOpen}
        myId={myId}
        onClose={() => setPickerOpen(false)}
        onPick={(item) => send(item)}
      />
    </div>
  );
}

/** Grey bubbles while a conversation loads. */
export function ChatShapes() {
  return (
    <div role="status" className="space-y-3 motion-safe:animate-pulse">
      <span className="sr-only">Loading…</span>
      {["w-3/5", "ml-auto w-2/5", "w-1/2"].map((w) => (
        <div key={w} aria-hidden className={`h-10 rounded-[1.125rem] bg-fill ${w}`} />
      ))}
    </div>
  );
}
