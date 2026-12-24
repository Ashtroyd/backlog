"use client";

import { useState } from "react";
import { useAuth } from "@/lib/backlog-store";
import { fetchConnections, type Connection } from "@/lib/social";
import { addToSharedBacklog } from "@/lib/shared-backlog";
import { SECTIONS, SECTION_SLUGS, type SectionSlug } from "@/lib/sections";
import { toast } from "@/lib/toast-bus";
import { searchTitles, useDebouncedSearch } from "@/lib/use-debounced-search";
import type { SearchResult } from "@/lib/types";
import { Modal } from "@/components/Modal";
import { CoverImage } from "@/components/CoverImage";
import { ChevronLeftIcon, PlusIcon, XIcon } from "@/components/icons";
import { SearchField, Segmented } from "@/components/ui/Controls";
import { Notice } from "@/components/ui/Feedback";
import { ListGroup } from "@/components/ui/List";
import {
  PersonRow,
  PosterRowShapes,
  RowButton,
  RowShapes,
  SheetFieldBar,
  TitleRow,
} from "../friends/parts";

/** Search a title, then pick which friend(s) to plan it with — each pick adds one joint shared-backlog row. */
export function AddSharedModal({
  open,
  onClose,
  onAdded,
}: {
  open: boolean;
  onClose: () => void;
  onAdded: () => void;
}) {
  const { session } = useAuth();
  const myId = session?.user?.id ?? null;

  const [slug, setSlug] = useState<SectionSlug>("games");
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<SearchResult | null>(null);
  const [friends, setFriends] = useState<Connection[] | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [sharedWith, setSharedWith] = useState<Set<string>>(new Set());

  const section = SECTIONS[slug];

  // Fresh slate every time the dialog opens — adjusted during render, so
  // the last session never paints.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setSlug("games");
      setQuery("");
      setPicked(null);
      setFriends(null);
      setSharedWith(new Set());
    }
  }

  // Debounced search against our proxy — same endpoint the section Add
  // dialog uses. The key holds while a title is picked, so Back returns to
  // the same results without searching again.
  const q = query.trim();
  const search = useDebouncedSearch(
    open && q.length >= 2 ? `${section.mediaType}:${q}` : null,
    (_, signal) => searchTitles(section.mediaType, q, signal),
  );
  const results = search.value ?? [];
  const searching = search.loading;
  const notice = search.error;

  function choose(r: SearchResult) {
    setPicked(r);
    setSharedWith(new Set());
    if (myId) {
      fetchConnections(myId)
        .then((c) => setFriends(c.friends))
        .catch(() => setFriends([]));
    }
  }

  async function share(f: Connection) {
    if (!picked || !myId) return;
    setBusyId(f.profile.id);
    const { error } = await addToSharedBacklog(myId, f.profile.id, {
      mediaType: section.mediaType,
      externalId: picked.externalId,
      title: picked.title,
      coverUrl: picked.coverUrl,
      releaseYear: picked.year,
      genres: picked.genres,
      meta: picked.meta,
    });
    setBusyId(null);
    if (!error || error === "duplicate") {
      setSharedWith((prev) => new Set(prev).add(f.profile.id));
      onAdded();
    } else {
      toast("error", error);
    }
  }

  return (
    <Modal open={open} onClose={onClose} sheet>
      {!picked ? (
        <div>
          <h2 className="sr-only">Add to shared backlog</h2>
          <SheetFieldBar
            button={
              <button type="button" onClick={onClose} aria-label="Close" className="btn-round">
                <XIcon aria-hidden />
              </button>
            }
          >
            <SearchField
              autoFocus
              value={query}
              onValueChange={setQuery}
              placeholder={section.searchPlaceholder}
              aria-label={section.searchPlaceholder}
            />
          </SheetFieldBar>

          <div className="space-y-4 px-4 pb-8 pt-3 lg:px-6">
            <Segmented
              label="Type"
              role="pressed"
              options={SECTION_SLUGS.map((s) => ({ value: s, label: SECTIONS[s].label }))}
              value={slug}
              onChange={(s) => {
                setSlug(s);
                setQuery("");
              }}
            />
            {notice && <Notice kind="error">{notice}</Notice>}
            {!notice && results.length === 0 &&
              (searching ? (
                <PosterRowShapes count={3} />
              ) : (
                <p className="type-secondary py-10 text-center">
                  {query.trim().length < 2
                    ? `Search for a ${section.singular} to plan with a friend.`
                    : "No results found."}
                </p>
              ))}

            {results.length > 0 && (
              <ListGroup as="ul">
                {results.map((r) => (
                  <li key={r.externalId}>
                    <TitleRow
                      title={r.title}
                      coverUrl={r.coverUrl}
                      detail={[r.year, r.genres.join(", ")].filter(Boolean).join(" · ")}
                      trailing={
                        <RowButton onClick={() => choose(r)}>
                          <PlusIcon aria-hidden /> Pick
                        </RowButton>
                      }
                    />
                  </li>
                ))}
              </ListGroup>
            )}
          </div>
        </div>
      ) : (
        <div>
          <SheetFieldBar
            button={
              <button
                type="button"
                onClick={() => setPicked(null)}
                aria-label="Back to search"
                title="Back to search"
                className="btn-round"
              >
                <ChevronLeftIcon aria-hidden />
              </button>
            }
          />

          <div className="px-4 pb-8 pt-2 lg:px-6">
            <div className="mb-5 flex items-center gap-3">
              <div className="relative h-15 w-10 shrink-0 overflow-hidden rounded-thumb bg-fill shadow-poster">
                <CoverImage src={picked.coverUrl} title={picked.title} sizes="40px" />
              </div>
              <div className="min-w-0">
                <h2 className="line-clamp-2 break-words text-[1.0625rem] font-semibold leading-snug text-ink">
                  {picked.title}
                </h2>
                <p className="type-secondary">Plan this with a friend</p>
              </div>
            </div>

            {friends === null ? (
              <RowShapes count={3} size={40} />
            ) : friends.length === 0 ? (
              <p className="type-secondary py-8 text-center">
                Add some friends first to build a shared backlog with them.
              </p>
            ) : (
              <ListGroup as="ul">
                {friends.map((f) => {
                  const shared = sharedWith.has(f.profile.id);
                  const busy = busyId === f.profile.id;
                  return (
                    <li key={f.friendshipId}>
                      <PersonRow
                        profile={f.profile}
                        trailing={
                          <RowButton
                            onClick={() => share(f)}
                            disabled={shared || busy}
                            busy={busy}
                            done={shared}
                          >
                            {shared ? "Added" : "Add"}
                          </RowButton>
                        }
                      />
                    </li>
                  );
                })}
              </ListGroup>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
