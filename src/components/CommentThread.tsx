"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useAuth } from "@/lib/backlog-store";
import {
  addComment,
  deleteComment,
  fetchComments,
  type Comment,
} from "@/lib/social";
import { timeAgo } from "@/lib/format";
import { Avatar } from "./Avatar";
import { SpinnerIcon, TrashIcon } from "./icons";

/**
 * Shared comment thread under a review. Any mutual friend who can see the
 * review can read and post; authors (and the review's owner) can delete.
 */
export function CommentThread({
  itemId,
  ownerId,
  onClose,
}: {
  itemId: string;
  ownerId: string;
  onClose?: () => void;
}) {
  const { session } = useAuth();
  const myId = session?.user?.id ?? null;

  const [comments, setComments] = useState<Comment[] | null>(null);
  const [body, setBody] = useState("");
  const [posting, setPosting] = useState(false);

  useEffect(() => {
    let alive = true;
    fetchComments(itemId)
      .then((c) => alive && setComments(c))
      .catch(() => alive && setComments([]));
    return () => {
      alive = false;
    };
  }, [itemId]);

  async function post() {
    if (!myId || !body.trim()) return;
    setPosting(true);
    const { comment } = await addComment(itemId, myId, body);
    setPosting(false);
    if (comment) {
      setComments((prev) => [...(prev ?? []), comment]);
      setBody("");
    }
  }

  async function remove(id: string) {
    setComments((prev) => (prev ?? []).filter((c) => c.id !== id));
    await deleteComment(id);
  }

  return (
    <div>
      <h3 className="type-footnote px-4 pb-2 font-semibold">
        {comments && comments.length > 0
          ? `${comments.length} comment${comments.length === 1 ? "" : "s"}`
          : "Comments"}
      </h3>

      {comments === null ? (
        <div className="flex justify-center py-4">
          <SpinnerIcon className="h-5 w-5 animate-spin text-muted" />
        </div>
      ) : comments.length === 0 ? (
        <p className="type-secondary px-4 pb-1">
          No comments yet — start the conversation.
        </p>
      ) : (
        <ul className="list-group">
          <AnimatePresence initial={false}>
            {comments.map((c) => {
              const canDelete = c.author.id === myId || myId === ownerId;
              return (
                <motion.li
                  key={c.id}
                  layout
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, height: 0 }}
                  className="list-row items-start py-3 [--inset:3.75rem]"
                >
                  {/* Hidden from assistive tech — the name link right after
                      repeats the same destination with a real accessible name. */}
                  <Link
                    href={`/friends/${c.author.username}`}
                    onClick={onClose}
                    aria-hidden="true"
                    tabIndex={-1}
                  >
                    <Avatar profile={c.author} size={32} />
                  </Link>
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-baseline gap-x-2 text-subhead leading-5">
                      <Link
                        href={`/friends/${c.author.username}`}
                        onClick={onClose}
                        className="min-w-0 break-words font-semibold text-ink hover:underline"
                      >
                        {c.author.display_name}
                      </Link>
                      <span className="type-footnote">{timeAgo(c.created_at)}</span>
                    </p>
                    <p className="mt-0.5 whitespace-pre-wrap break-words text-subhead leading-5 text-body">
                      {c.body}
                    </p>
                  </div>
                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => remove(c.id)}
                      title="Delete comment"
                      className="-my-2.5 -mr-3 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:text-danger active:text-danger lg:-my-1 lg:-mr-1.5 lg:h-8 lg:w-8"
                    >
                      <TrashIcon className="h-4.5 w-4.5 lg:h-4 lg:w-4" />
                    </button>
                  )}
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ul>
      )}

      <div className="mt-3 flex items-end gap-2">
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={1}
          placeholder="Add a comment…"
          aria-label="Add a comment"
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) post();
          }}
          className="field field-sizing-content max-h-32 flex-1 resize-none"
        />
        <button
          type="button"
          onClick={post}
          disabled={posting || !body.trim()}
          className={`btn ${body.trim() ? "btn-prominent" : ""}`}
        >
          {posting ? <SpinnerIcon className="h-4 w-4 animate-spin" /> : "Post"}
        </button>
      </div>
    </div>
  );
}
