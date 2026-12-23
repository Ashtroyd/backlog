"use client";

import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useAuth } from "@/lib/backlog-store";
import { useDebouncedSearch } from "@/lib/use-debounced-search";
import {
  acceptRequest,
  fetchConnections,
  fetchFriendStats,
  fetchRecommendations,
  removeFriendship,
  searchProfiles,
  sendFriendRequest,
  type Connection,
  type FriendStat,
  type Recommendation,
} from "@/lib/social";
import type { Profile } from "@/lib/types";
import { TITLE_DROPS } from "../page-title";
import { FriendsTabs } from "@/components/FriendsTabs";
import { StarRating } from "@/components/StarRating";
import { RecommendationModal } from "./RecommendationModal";
import { SearchField } from "@/components/ui/Controls";
import { ListGroup, SectionHeading } from "@/components/ui/List";
import { CheckIcon, SpinnerIcon, UserPlusIcon, XIcon } from "@/components/icons";
import { PersonRow, PosterTile, RowButton, RowShapes, TILE_GRID, TILE_SIZES } from "./parts";

/** One readable column for people on desktop. */
const COLUMN = "lg:max-w-[41rem]";

export default function FriendsHub() {
  const { session, profile } = useAuth();
  const myId = session?.user?.id ?? null;

  const [friends, setFriends] = useState<Connection[]>([]);
  const [incoming, setIncoming] = useState<Connection[]>([]);
  const [outgoing, setOutgoing] = useState<Connection[]>([]);
  const [stats, setStats] = useState<Map<string, FriendStat>>(new Map());
  const [recs, setRecs] = useState<Recommendation[]>([]);
  const [openRec, setOpenRec] = useState<Recommendation | null>(null);
  const [loaded, setLoaded] = useState(false);

  // Bumped by anything that changes a friendship; the effect below refetches.
  const [version, setVersion] = useState(0);
  const load = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    if (!myId) return;
    let alive = true;
    (async () => {
      const conns = await fetchConnections(myId);
      if (!alive) return;
      setFriends(conns.friends);
      setIncoming(conns.incoming);
      setOutgoing(conns.outgoing);
      setLoaded(true);
      const [s, r] = await Promise.all([
        fetchFriendStats(conns.friends),
        fetchRecommendations(myId, conns.friends),
      ]);
      if (!alive) return;
      setStats(s);
      setRecs(r);
    })();
    return () => {
      alive = false;
    };
  }, [myId, version]);

  if (!profile) return null;

  return (
    <div className={TITLE_DROPS}>
      <FriendsTabs active="people" />

      <AddFriend myId={myId!} onChanged={load} existing={friends} outgoing={outgoing} />

      {incoming.length > 0 && (
        <Section title="Friend requests">
          <ListGroup as="ul" className={COLUMN}>
            {incoming.map((c) => (
              <RequestRow key={c.friendshipId} conn={c} onChanged={load} incoming />
            ))}
          </ListGroup>
        </Section>
      )}

      <Section title={`Friends${friends.length ? ` · ${friends.length}` : ""}`}>
        <div className={COLUMN}>
          {!loaded ? (
            <RowShapes count={3} />
          ) : friends.length === 0 ? (
            <p className="type-secondary">
              You haven&apos;t added anyone yet. Search a handle above to send your
              first friend request.
            </p>
          ) : (
            <ListGroup as="ul">
              {friends.map((c) => (
                <li key={c.friendshipId}>
                  <FriendRow conn={c} stat={stats.get(c.profile.id)} />
                </li>
              ))}
            </ListGroup>
          )}
          {outgoing.length > 0 && (
            <p className={`type-footnote mt-2 break-words ${friends.length > 0 ? "px-4" : ""}`}>
              Pending: {outgoing.map((c) => `@${c.profile.username}`).join(", ")}
            </p>
          )}
        </div>
      </Section>

      {recs.length > 0 && (
        <Section title="From your friends">
          <p className="type-secondary -mt-2.5 mb-3">
            Highly rated by friends, not in your backlog yet.
          </p>
          <div className={TILE_GRID}>
            {recs.map((r) => (
              <RecommendationCard
                key={`${r.item.media_type}:${r.item.external_id}`}
                rec={r}
                onOpen={() => setOpenRec(r)}
              />
            ))}
          </div>
        </Section>
      )}

      <RecommendationModal
        rec={openRec}
        onClose={() => setOpenRec(null)}
        onAdded={(key) => {
          setRecs((prev) =>
            prev.filter((r) => `${r.item.media_type}:${r.item.external_id}` !== key),
          );
          setOpenRec(null);
        }}
      />
    </div>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mt-7 lg:mt-9">
      <SectionHeading>{title}</SectionHeading>
      {children}
    </section>
  );
}

function AddFriend({
  myId,
  onChanged,
  existing,
  outgoing,
}: {
  myId: string;
  onChanged: () => void;
  existing: Connection[];
  outgoing: Connection[];
}) {
  const [query, setQuery] = useState("");
  const [sentIds, setSentIds] = useState<Set<string>>(new Set());
  const [note, setNote] = useState<{ text: string; error: boolean } | null>(null);

  const knownIds = new Set([
    ...existing.map((c) => c.profile.id),
    ...outgoing.map((c) => c.profile.id),
  ]);

  const q = query.trim();
  const search = useDebouncedSearch(
    q.length >= 2 ? q : null,
    (key) => searchProfiles(key, myId),
    300,
  );
  const results = search.value ?? [];
  const searching = search.loading;

  async function add(p: Profile) {
    setNote(null);
    const { error, accepted } = await sendFriendRequest(myId, p.id);
    if (error) {
      setNote({ text: error, error: true });
      return;
    }
    setSentIds((prev) => new Set(prev).add(p.id));
    setNote({
      text: accepted
        ? `You're now friends with ${p.display_name}.`
        : `Request sent to ${p.display_name}.`,
      error: false,
    });
    onChanged();
  }

  return (
    <div className={`mt-4 ${COLUMN}`}>
      <div className="relative lg:w-80">
        <SearchField
          value={query}
          onValueChange={setQuery}
          placeholder="Add a friend by their @handle…"
          aria-label="Add a friend by their handle"
          autoCapitalize="none"
          autoCorrect="off"
        />
        {searching && (
          <SpinnerIcon
            aria-hidden
            className="absolute right-10 top-1/2 -mt-2 h-4 w-4 animate-spin text-muted"
          />
        )}
      </div>

      {note && (
        <p
          role={note.error ? "alert" : "status"}
          className={`type-footnote mt-2 px-4 ${note.error ? "text-danger" : "text-done"}`}
        >
          {note.text}
        </p>
      )}

      <AnimatePresence>
        {results.length > 0 && (
          <motion.ul
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="list-group mt-2"
          >
            {results.map((p) => {
              const already = knownIds.has(p.id) || sentIds.has(p.id);
              return (
                <li key={p.id}>
                  <PersonRow
                    profile={p}
                    href={`/friends/${p.username}`}
                    trailing={
                      <RowButton onClick={() => add(p)} disabled={already} done={already}>
                        {already ? (
                          "Sent"
                        ) : (
                          <>
                            <UserPlusIcon aria-hidden /> Add
                          </>
                        )}
                      </RowButton>
                    }
                  />
                </li>
              );
            })}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}

function RequestRow({
  conn,
  onChanged,
  incoming,
}: {
  conn: Connection;
  onChanged: () => void;
  incoming: boolean;
}) {
  const [busy, setBusy] = useState(false);

  async function accept() {
    setBusy(true);
    await acceptRequest(conn.friendshipId);
    setBusy(false);
    onChanged();
  }
  async function remove() {
    setBusy(true);
    await removeFriendship(conn.friendshipId);
    setBusy(false);
    onChanged();
  }

  return (
    <li>
      <PersonRow
        profile={conn.profile}
        href={`/friends/${conn.profile.username}`}
        trailing={
          <span className="flex flex-wrap items-center justify-end gap-[min(0.75rem,12px)]">
            {incoming && (
              <RowButton onClick={accept} disabled={busy}>
                <CheckIcon aria-hidden /> Accept
              </RowButton>
            )}
            <button
              type="button"
              onClick={remove}
              disabled={busy}
              title={incoming ? "Decline" : "Cancel"}
              aria-label={incoming ? "Decline" : "Cancel"}
              className="btn-round h-[2.125rem] w-[2.125rem] after:absolute after:-inset-[5px] lg:h-7 lg:w-7"
            >
              <XIcon aria-hidden className="h-4 w-4 lg:h-3.5 lg:w-3.5" />
            </button>
          </span>
        }
      />
    </li>
  );
}

function FriendRow({
  conn,
  stat,
}: {
  conn: Connection;
  stat: FriendStat | undefined;
}) {
  return (
    <PersonRow profile={conn.profile} size={44} href={`/friends/${conn.profile.username}`}>
      <span className="type-footnote mt-0.5 flex items-center gap-1">
        <span>{stat ? `${stat.total} titles` : "…"}</span>
        {stat && stat.total > 0 && <span>· {stat.completed} done</span>}
        {stat?.avgRating != null && (
          <>
            · <StarRating value={Math.round(stat.avgRating * 2) / 2} size={11} />
          </>
        )}
      </span>
    </PersonRow>
  );
}

function RecommendationCard({
  rec,
  onOpen,
}: {
  rec: Recommendation;
  onOpen: () => void;
}) {
  const { item } = rec;
  const names = rec.raters.map((r) => r.profile.display_name);
  const label =
    names.length === 1 ? names[0] : `${names[0]} +${names.length - 1}`;

  return (
    <button
      type="button"
      onClick={onOpen}
      className="block min-w-0 cursor-pointer rounded-poster text-left active:opacity-80"
      title={item.title}
    >
      <PosterTile title={item.title} coverUrl={item.cover_url} sizes={TILE_SIZES}>
        <StarRating value={Math.round(rec.avg * 2) / 2} size={11} />
        <span className="block truncate">{label}</span>
      </PosterTile>
    </button>
  );
}
