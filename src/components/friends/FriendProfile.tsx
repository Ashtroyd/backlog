"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/backlog-store";
import {
  acceptRequest,
  computeTasteMatch,
  fetchFavorites,
  fetchFriendByUsername,
  fetchUserItems,
  removeFriendship,
  sendFriendRequest,
  type FriendView,
} from "@/lib/social";
import type { BacklogItem } from "@/lib/types";
import { UserPlusIcon } from "@/components/icons";
import { SectionHeading } from "@/components/ui/List";
import { EmptyState } from "@/components/ui/Feedback";
import { useConfirm } from "@/components/ConfirmDialog";
import { FriendLibrary } from "./FriendLibrary";
import { TasteMatchCard } from "./TasteMatchCard";
import { ProfileHero, ProfileHeroShape } from "./ProfileHero";
import { FavouritesRow } from "./FavouritesRow";
import { TopPicksMonthSection } from "./TopPicksMonthSection";
import { PosterWall } from "./PosterWall";
import { FriendItemModal } from "./FriendItemModal";
import { TileShapes } from "./parts";

const BACK = { label: "Friends", href: "/friends" };

export default function FriendProfile({ username }: { username: string }) {
  const { session } = useAuth();
  const router = useRouter();
  const myId = session?.user?.id ?? null;
  const confirm = useConfirm();

  const [view, setView] = useState<FriendView | null | "missing">(null);
  const [theirItems, setTheirItems] = useState<BacklogItem[]>([]);
  const [myItems, setMyItems] = useState<BacklogItem[]>([]);
  const [theirFavorites, setTheirFavorites] = useState<BacklogItem[]>([]);
  // False until their library has arrived, so nothing reads as empty meanwhile.
  const [itemsReady, setItemsReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [wallItemId, setWallItemId] = useState<string | null>(null);

  // Bumped after any friendship action; the effect below refetches.
  const [version, setVersion] = useState(0);
  const load = () => setVersion((v) => v + 1);

  useEffect(() => {
    if (!myId) return;
    let alive = true;
    (async () => {
      const v = await fetchFriendByUsername(username, myId);
      if (!alive) return;
      if (!v) {
        setView("missing");
        return;
      }
      setView(v);
      if (v.relation === "friends" || v.relation === "self") {
        try {
          const [theirs, mine, favs] = await Promise.all([
            fetchUserItems(v.profile.id),
            v.relation === "friends" ? fetchUserItems(myId) : Promise.resolve([]),
            fetchFavorites(v.profile.id),
          ]);
          if (!alive) return;
          setTheirItems(theirs);
          setMyItems(mine);
          setTheirFavorites(favs);
        } finally {
          if (alive) setItemsReady(true);
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [username, myId, version]);

  const myItemsByKey = useMemo(
    () => new Map(myItems.map((i) => [`${i.media_type}:${i.external_id}`, i])),
    [myItems],
  );
  const taste = useMemo(
    () => computeTasteMatch(myItems, theirItems),
    [myItems, theirItems],
  );

  if (view === null) return <ProfileHeroShape username={username} back={BACK} />;

  if (view === "missing") {
    return (
      <EmptyState
        as="h1"
        title="No such handle"
        action={
          <Link href="/friends" className="btn">
            Back to friends
          </Link>
        }
      >
        There&apos;s no one here with the handle @{username}.
      </EmptyState>
    );
  }

  const { profile, relation, friendshipId } = view;
  const wallItem = theirItems.find((i) => i.id === wallItemId) ?? null;

  async function act(fn: () => Promise<unknown>) {
    setBusy(true);
    await fn();
    setBusy(false);
    load();
  }

  return (
    <div>
      <ProfileHero
        profile={profile}
        back={BACK}
        actions={
          <>
              {relation === "none" && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => act(() => sendFriendRequest(myId!, profile.id))}
                  className="btn btn-prominent"
                >
                  <UserPlusIcon aria-hidden className="h-[1.125rem] w-[1.125rem]" /> Add friend
                </button>
              )}
              {relation === "outgoing" && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => act(() => removeFriendship(friendshipId!))}
                  className="btn"
                >
                  Requested · Cancel
                </button>
              )}
              {relation === "incoming" && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => act(() => acceptRequest(friendshipId!))}
                  className="btn btn-prominent"
                >
                  Accept request
                </button>
              )}
              {relation === "friends" && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    const ok = await confirm({
                      title: `Remove ${profile.display_name}?`,
                      message:
                        "You'll stop seeing each other's libraries, and they'd need to send a new request to reconnect.",
                      confirmLabel: "Unfriend",
                      danger: true,
                    });
                    if (ok) act(() => removeFriendship(friendshipId!));
                  }}
                  className="btn"
                >
                  Friends ✓
                </button>
              )}
              {relation === "self" && (
                <button
                  type="button"
                  onClick={() => router.push("/profile")}
                  className="btn"
                >
                  Edit profile
                </button>
              )}
          </>
        }
      />

      {(relation === "friends" || relation === "self") &&
        (itemsReady ? (
          <div className="mt-7 space-y-7 lg:mt-8 lg:space-y-9">
            {relation === "friends" && (
              <TasteMatchCard match={taste} friendName={profile.display_name} />
            )}
            {theirFavorites.length > 0 && (
              <section>
                <SectionHeading>Favourites</SectionHeading>
                <FavouritesRow favorites={theirFavorites} />
              </section>
            )}
            <TopPicksMonthSection
              userId={profile.id}
              friend={relation === "friends" ? { profile, myItemsByKey } : undefined}
            />
            <PosterWall
              items={theirItems}
              heading={relation === "self" ? "Your wall" : `${profile.display_name}'s wall`}
              onOpen={(item) => setWallItemId(item.id)}
            />
            <FriendLibrary
              items={theirItems}
              profile={profile}
              myItemsByKey={relation === "friends" ? myItemsByKey : new Map()}
            />
          </div>
        ) : (
          <div className="mt-8">
            <TileShapes count={6} />
          </div>
        ))}

      <FriendItemModal
        item={wallItem}
        profile={profile}
        mine={
          wallItem && relation === "friends"
            ? (myItemsByKey.get(`${wallItem.media_type}:${wallItem.external_id}`) ?? null)
            : null
        }
        onClose={() => setWallItemId(null)}
      />

      {(relation === "none" || relation === "outgoing" || relation === "incoming") && (
          <p className="type-secondary mx-auto mt-8 max-w-sm text-pretty text-center lg:mx-0 lg:text-left">
            {relation === "incoming"
              ? `${profile.display_name} sent you a friend request. Accept it to see their backlog and ratings.`
              : relation === "outgoing"
                ? `Waiting for ${profile.display_name} to accept your request. Once they do, you'll see their backlog here.`
                : `Become friends with ${profile.display_name} to see their backlog, ratings and reviews.`}
          </p>
      )}
    </div>
  );
}
