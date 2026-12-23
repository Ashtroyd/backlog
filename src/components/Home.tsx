"use client";
import { useEpisodesMany } from "@/lib/use-episodes";
import { formatNextAir, splitUpNext } from "@/lib/up-next";
import type { EpisodeAvailability } from "@/lib/episode-data";

import Link from "next/link";
import Image from "next/image";
import dynamic from "next/dynamic";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion } from "motion/react";
import {
  fetchAllMyItems,
  fetchContinueItems,
  fetchRecentReviews,
  removeItemDirect,
  updateItemDirect,
  useAuth,
  type UpdatePatch,
} from "@/lib/backlog-store";
import {
  fetchConnections,
  fetchRecommendations,
  updateProfile,
  type Recommendation,
} from "@/lib/social";
import {
  currentMonth,
  fetchTopPicks,
  fetchTopPicksForUsers,
  monthLabel,
  type TopPick,
} from "@/lib/top-picks";
import { SECTION_BY_MEDIA, SECTIONS, type Section } from "@/lib/sections";
import { toast } from "@/lib/toast-bus";
import { removeWithUndo, saveWithUndo } from "@/lib/undo";
import { undoPatchFor } from "@/lib/quick-edit";
import { todayISODate } from "@/lib/format";
import { nextWatchEpisodes } from "@/lib/watch-history";
import type { BacklogItem, Profile } from "@/lib/types";
import { Avatar } from "./Avatar";
import { CoverImage } from "./CoverImage";
import { DetailModal } from "./DetailModal";
import { StarRating } from "./StarRating";
import { FriendItemModal } from "./friends/FriendItemModal";
import { RecommendationModal } from "./friends/RecommendationModal";
import { TopPicksPicker } from "./TopPicksPicker";
import { TrendingSection } from "./TrendingSection";
import { EditUpNextSheet } from "./EditUpNextSheet";
import { GoalSheet, GoalsCard, useGoalYear } from "./Goals";
import { SteamSuggestions } from "./Steam";
import { SkeletonShelves } from "./AppSkeleton";
import { readUserCache, writeUserCache } from "@/lib/boot-cache";
import { onSteamChange } from "@/lib/steam-client";
import { useOnline } from "@/lib/use-online";
import { ChevronRightIcon, PlusIcon } from "./icons";

type FriendPicks = { profile: Profile; picks: TopPick[] };
const NO_ITEMS: BacklogItem[] = [];
const StartPicker = dynamic(() => import("./StartPicker"));
const WatchTonightModal = dynamic(() => import("./WatchTonightModal").then((module) => module.WatchTonightModal));

type UpNextCache = {
  month: string;
  continueItems: BacklogItem[];
  reviews: BacklogItem[];
  recs: Recommendation[] | null;
  picks: TopPick[] | null;
  friendPicks: FriendPicks[] | null;
};

// FriendItemModal always wants a Profile, but Home.tsx has no single friend
// in scope until a pick is actually clicked — this stand-in is only ever
// passed alongside a null item, which the modal never renders.
const EMPTY_PROFILE: Profile = {
  id: "",
  username: "",
  display_name: "",
  avatar_url: null,
  banner_url: null,
  bio: null,
  home_layout: null,
};

/** Every shelf the homescreen can show, in the app's default order. */
const DEFAULT_ORDER = [
  "continue",
  "waiting",
  "ended",
  "reviews",
  "friends",
  "picks",
  "trending",
] as const;
type SectionKey = (typeof DEFAULT_ORDER)[number];

/** One title can sit on several shelves at once, so each card's cover gets
    its own layoutId; the detail sheet borrows the one that was tapped. */
function shelfCoverId(shelf: SectionKey, itemId: string) {
  return `cover-${shelf}-${itemId}`;
}

const SHELF_LABELS: Record<SectionKey, string> = {
  continue: "Continue",
  waiting: "Waiting",
  ended: "Finished Airing",
  reviews: "Recent Reviews",
  friends: "From Your Friends",
  picks: "Top Picks",
  trending: "Trending",
};

/** Saved layouts are a list of keys; hidden shelves are stored as
    "hidden:<key>" so older saves (no prefix) still read as all-visible. */
const HIDDEN_PREFIX = "hidden:";

/** Merges a saved layout with the current default set: drops keys the app
    no longer knows about, and appends any new ones the user has never arranged. */
function parseLayout(saved: string[] | null | undefined): {
  order: SectionKey[];
  hidden: Set<SectionKey>;
} {
  const known = new Set<string>(DEFAULT_ORDER);
  const hidden = new Set<SectionKey>();
  const kept: SectionKey[] = [];
  for (const raw of saved ?? []) {
    const isHidden = raw.startsWith(HIDDEN_PREFIX);
    const key = isHidden ? raw.slice(HIDDEN_PREFIX.length) : raw;
    if (!known.has(key) || kept.includes(key as SectionKey)) continue;
    kept.push(key as SectionKey);
    if (isHidden) hidden.add(key as SectionKey);
  }
  // A shelf added since the layout was saved goes right after the shelf it
  // follows by default (Waiting after Continue), not at the very bottom.
  const order = [...kept];
  DEFAULT_ORDER.forEach((key, i) => {
    if (order.includes(key)) return;
    const after = i > 0 ? order.indexOf(DEFAULT_ORDER[i - 1]) : -1;
    order.splice(after + 1, 0, key);
  });
  return { order, hidden };
}

function serializeLayout(order: SectionKey[], hidden: Set<SectionKey>): string[] {
  return order.map((k) => (hidden.has(k) ? `${HIDDEN_PREFIX}${k}` : k));
}

/**
 * The app's landing page: a few quiet, high-signal shelves rather than a
 * dashboard — what you're mid-way through, recent reviews, what friends are
 * loving, and a personal highlight reel the user curates each month.
 * "Edit Up Next" reorders and hides shelves.
 */
export default function Home() {
  const [watchTonightOpen, setWatchTonightOpen] = useState(false);
  const { session, profile, setProfile } = useAuth();
  const myId = session?.user?.id ?? null;
  const goalYear = useGoalYear(myId);
  const [goalsOpen, setGoalsOpen] = useState(false);
  const month = currentMonth();

  // Last visit's shelves draw straight away and are replaced as fresh data
  // lands. Top picks are per month, so a new month starts without them.
  const [cached] = useState(() => {
    const c = readUserCache<UpNextCache>("upnext", myId);
    return c && c.month !== month ? { ...c, picks: null, friendPicks: null } : c;
  });
  const [continueItems, setContinueItems] = useState<BacklogItem[] | null>(
    cached?.continueItems ?? null,
  );
  const [reviews, setReviews] = useState<BacklogItem[] | null>(cached?.reviews ?? null);
  // In-progress titles split by whether there's anything to watch yet.
  const episodes = useEpisodesMany(continueItems ?? NO_ITEMS);
  const upNext = useMemo(
    () => splitUpNext(continueItems ?? NO_ITEMS, episodes),
    [continueItems, episodes],
  );
  const [recs, setRecs] = useState<Recommendation[] | null>(cached?.recs ?? null);
  const [openRec, setOpenRec] = useState<Recommendation | null>(null);
  const [picks, setPicks] = useState<TopPick[] | null>(cached?.picks ?? null);
  const [friendPicks, setFriendPicks] = useState<FriendPicks[] | null>(
    cached?.friendPicks ?? null,
  );

  // Keep that copy current once the essentials have loaded.
  useEffect(() => {
    if (!myId || continueItems === null || reviews === null || picks === null) return;
    writeUserCache<UpNextCache>("upnext", myId, {
      month,
      continueItems,
      reviews,
      recs,
      picks,
      friendPicks,
    });
  }, [myId, month, continueItems, reviews, recs, picks, friendPicks]);
  const [openFriendPick, setOpenFriendPick] = useState<{
    item: BacklogItem;
    profile: Profile;
  } | null>(null);
  const [allItems, setAllItems] = useState<BacklogItem[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [startPickerOpen, setStartPickerOpen] = useState(false);
  const [startPickerMounted, setStartPickerMounted] = useState(false);

  // Opening a title from a shelf shows its review right here — no navigating
  // to the section page first. `openSection` only updates when a new item is
  // opened (not on close), so it stays correct through the close animation.
  const [openItem, setOpenItem] = useState<BacklogItem | null>(null);
  const [openSection, setOpenSection] = useState<Section | null>(null);

  // Seeded from the profile's saved layout once it arrives (profile loads
  // asynchronously, so this can't just be a lazy useState initializer).
  const [layout, setLayout] = useState(() => parseLayout(profile?.home_layout ?? null));
  const [editOpen, setEditOpen] = useState(false);
  // Bumped on each open so the edit sheet starts from the saved layout.
  const [editSession, setEditSession] = useState(0);
  const layoutInitialized = useRef(false);
  useEffect(() => {
    if (profile && !layoutInitialized.current) {
      layoutInitialized.current = true;
      setLayout(parseLayout(profile.home_layout));
    }
  }, [profile]);

  // Which shelf the open title came from, so its cover grows out of that
  // card (and back into it on close — hence not cleared with openItem).
  const [openCoverId, setOpenCoverId] = useState<string | undefined>(undefined);

  function openItemModal(item: BacklogItem, shelf: SectionKey) {
    setOpenCoverId(shelfCoverId(shelf, item.id));
    setOpenSection(SECTION_BY_MEDIA[item.media_type]);
    setOpenItem(item);
  }

  /** Patches an item wherever it appears on the homescreen's own shelves. */
  function patchLocalItem(id: string, fields: Partial<BacklogItem>) {
    setOpenItem((prev) => prev?.id === id ? { ...prev, ...fields } : prev);
    setContinueItems(
      (prev) =>
        prev?.map((i) => (i.id === id ? { ...i, ...fields } : i)) ?? prev,
    );
    setReviews(
      (prev) =>
        prev?.map((i) => (i.id === id ? { ...i, ...fields } : i)) ?? prev,
    );
    setPicks(
      (prev) =>
        prev?.map((p) =>
          p.item.id === id ? { ...p, item: { ...p.item, ...fields } } : p,
        ) ?? prev,
    );
  }

  async function saveItem(item: BacklogItem, patch: UpdatePatch) {
    const result = await updateItemDirect(item, patch);
    if (!result.error) {
      patchLocalItem(item.id, result.fields as Partial<BacklogItem>);
      // Started (or put back) in progress: onto the front of the shelves.
      if (result.fields.status === "in_progress") {
        setContinueItems((prev) => [
          { ...item, ...result.fields } as BacklogItem,
          ...(prev ?? []).filter((row) => row.id !== item.id),
        ]);
      }
      if (result.fields.status && result.fields.status !== "in_progress") {
        setContinueItems(
          (prev) => prev?.filter((i) => i.id !== item.id) ?? prev,
        );
      }
    }
    return result;
  }

  async function handleModalUpdate(id: string, patch: UpdatePatch) {
    if (!openItem || openItem.id !== id)
      return { error: "Title no longer open." };
    return saveItem(openItem, patch);
  }

  /** Remove with an Undo toast: off the shelves now, deleted after the window. */
  async function handleModalRemove(id: string) {
    const title = openItem?.id === id ? openItem.title : "title";
    // This handler is recreated each render, so these are the current shelves.
    const before = { c: continueItems, r: reviews, p: picks };
    removeWithUndo({
      message: `Removed ${title}`,
      hide: () => {
        setContinueItems((prev) => prev?.filter((i) => i.id !== id) ?? prev);
        setReviews((prev) => prev?.filter((i) => i.id !== id) ?? prev);
        setPicks((prev) => prev?.filter((p) => p.item.id !== id) ?? prev);
      },
      restore: () => {
        setContinueItems(before.c);
        setReviews(before.r);
        setPicks(before.p);
      },
      commit: () => removeItemDirect(id),
    });
    return { error: null };
  }

  const loadPicks = useCallback(
    () => (myId ? fetchTopPicks(myId, month).then(setPicks) : Promise.resolve()),
    [myId, month],
  );

  // Offline, the cached shelves stand; coming back online refreshes them.
  const online = useOnline();

  // A Steam sync puts the games just played at the front of Continue.
  useEffect(() => {
    if (!myId) return;
    return onSteamChange(() => {
      fetchContinueItems(myId, 24).then(setContinueItems).catch(() => {});
    });
  }, [myId]);

  useEffect(() => {
    if (!myId || !online) return;
    // A failed shelf shows as empty rather than leaving placeholders up.
    fetchContinueItems(myId, 24)
      .then(setContinueItems)
      .catch(() => setContinueItems((prev) => prev ?? []));
    fetchRecentReviews(myId)
      .then(setReviews)
      .catch(() => setReviews((prev) => prev ?? []));
    fetchConnections(myId).then((c) => {
      fetchRecommendations(myId, c.friends).then(setRecs);
      const friendIds = c.friends.map((f) => f.profile.id);
      fetchTopPicksForUsers(friendIds, month).then((byUser) => {
        setFriendPicks(
          c.friends
            .map((f) => ({
              profile: f.profile,
              picks: byUser.get(f.profile.id) ?? [],
            }))
            .filter((f) => f.picks.length > 0),
        );
      });
    });
    loadPicks().catch(() => setPicks((prev) => prev ?? []));
  }, [myId, month, loadPicks, online]);

  function openPicker() {
    if (!myId) return;
    fetchAllMyItems(myId).then(setAllItems);
    setPickerOpen(true);
  }

  function hasContent(key: SectionKey): boolean {
    switch (key) {
      case "continue":
        return upNext.continue.length > 0;
      case "waiting":
        return upNext.waiting.length > 0;
      case "ended":
        return upNext.ended.length > 0;
      case "reviews":
        return !!reviews && reviews.length > 0;
      case "friends":
        return !!recs && recs.length > 0;
      case "picks":
        return true;
      case "trending":
        return !!myId;
    }
  }

  function saveLayout(order: SectionKey[], hidden: Set<SectionKey>) {
    setLayout({ order, hidden });
    if (!myId) return;
    updateProfile(myId, { home_layout: serializeLayout(order, hidden) }).then(
      ({ profile: updated }) => {
        if (updated) setProfile(updated);
      },
    );
  }

  function renderSection(key: SectionKey): React.ReactNode {
    switch (key) {
      case "continue":
        return upNext.continue.length > 0 ? (
          <HomeSection title="Continue">
            <Shelf>
              {upNext.continue.map((item) => (
                <ContinueCard
                  key={item.id}
                  item={item}
                  availability={episodes[item.id]}
                  onOpen={() => openItemModal(item, "continue")}
                  onSave={saveItem}
                />
              ))}
            </Shelf>
          </HomeSection>
        ) : null;

      case "waiting":
        return upNext.waiting.length > 0 ? (
          <HomeSection
            title="Waiting"
            action={
              <Link
                href="/calendar"
                className="flex min-h-11 items-center gap-0.5 text-subhead text-accent hover:text-accent-hover"
              >
                See calendar
                <ChevronRightIcon className="h-4 w-4" />
              </Link>
            }
          >
            <Shelf>
              {upNext.waiting.map((item) => (
                <WaitingCard
                  key={item.id}
                  item={item}
                  availability={episodes[item.id]}
                  onOpen={() => openItemModal(item, "waiting")}
                />
              ))}
            </Shelf>
          </HomeSection>
        ) : null;

      case "ended":
        return upNext.ended.length > 0 ? (
          <HomeSection title="Finished Airing">
            <Shelf>
              {upNext.ended.map((item) => (
                <EndedCard
                  key={item.id}
                  item={item}
                  onOpen={() => openItemModal(item, "ended")}
                  onComplete={() =>
                    saveWithUndo({
                      message: `${item.title} · Completed`,
                      save: (p: UpdatePatch) => saveItem(item, p),
                      patch: { status: "completed" },
                      undo: undoPatchFor(item, { status: "completed" }),
                    })
                  }
                />
              ))}
            </Shelf>
          </HomeSection>
        ) : null;

      case "reviews":
        return reviews && reviews.length > 0 ? (
          <HomeSection title="Recent Reviews">
            <Shelf>
              {reviews.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => openItemModal(item, "reviews")}
                  className="flex w-80 shrink-0 snap-start gap-4 rounded-xl border border-line bg-surface p-4 text-left transition-colors hover:border-line-strong"
                >
                  <motion.div
                    layoutId={shelfCoverId("reviews", item.id)}
                    className="relative h-28 w-20 shrink-0 overflow-hidden rounded-lg bg-ivory"
                  >
                    <CoverImage
                      src={item.cover_url}
                      title={item.title}
                      sizes="80px"
                    />
                  </motion.div>
                  <div className="min-w-0">
                    <p className="line-clamp-2 text-sm font-medium text-ink">
                      {item.title}
                    </p>
                    {item.rating != null && (
                      <div className="mt-1.5">
                        <StarRating value={item.rating} size={12} />
                      </div>
                    )}
                    <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-body">
                      {item.review ?? item.current_thoughts}
                    </p>
                  </div>
                </button>
              ))}
            </Shelf>
          </HomeSection>
        ) : null;

      case "friends":
        return recs && recs.length > 0 ? (
          <HomeSection
            title="From Your Friends"
           
            action={
              <Link
                href="/friends"
                className="flex min-h-11 items-center gap-0.5 text-subhead text-accent hover:text-accent-hover"
              >
                See All
                <ChevronRightIcon className="h-4 w-4" />
              </Link>
            }
          >
            <Shelf>
              {recs.slice(0, 6).map((r) => {
                const names = r.raters.map((x) => x.profile.display_name);
                const label =
                  names.length === 1
                    ? names[0]
                    : `${names[0]} +${names.length - 1}`;
                return (
                  <ShelfCard
                    key={`${r.item.media_type}:${r.item.external_id}`}
                    onClick={() => setOpenRec(r)}
                    coverUrl={r.item.cover_url}
                    title={r.item.title}
                    ratingValue={Math.round(r.avg * 2) / 2}
                    subtitle={label}
                  />
                );
              })}
            </Shelf>
          </HomeSection>
        ) : null;

      case "picks":
        return (
          <HomeSection
            title={`Top Picks · ${monthLabel(month)}`}
           
            action={
              picks && picks.length > 0 ? (
                <button
                  type="button"
                  onClick={openPicker}
                  className="min-h-11 text-subhead text-accent hover:text-accent-hover"
                >
                  Edit
                </button>
              ) : null
            }
          >
            {picks == null ? null : picks.length === 0 ? (
              <button
                type="button"
                onClick={openPicker}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-line py-8 text-sm font-medium text-muted transition-colors hover:border-line-strong hover:text-ink"
              >
                <PlusIcon className="h-4 w-4" />
                Choose up to 5 favourites to feature this month
              </button>
            ) : (
              <Shelf>
                {picks.map((p) => (
                  <ShelfCard
                    key={p.id}
                    onClick={() => openItemModal(p.item, "picks")}
                    coverLayoutId={shelfCoverId("picks", p.item.id)}
                    coverUrl={p.item.cover_url}
                    title={p.item.title}
                    ratingValue={p.item.rating}
                    subtitle={SECTION_BY_MEDIA[p.item.media_type].label}
                  />
                ))}
              </Shelf>
            )}

            {friendPicks && friendPicks.length > 0 && (
              <div className="mt-8 space-y-6">
                {friendPicks.map((f) => (
                  <div key={f.profile.id}>
                    <Link
                      href={`/friends/${f.profile.username}`}
                      className="mb-2.5 flex w-fit items-center gap-2 text-sm font-medium text-ink transition-colors hover:text-accent"
                    >
                      <Avatar profile={f.profile} size={22} />
                      {f.profile.display_name}
                    </Link>
                    <Shelf>
                      {f.picks.map((p) => (
                        <ShelfCard
                          key={p.id}
                          onClick={() =>
                            setOpenFriendPick({
                              item: p.item,
                              profile: f.profile,
                            })
                          }
                          coverUrl={p.item.cover_url}
                          title={p.item.title}
                          ratingValue={p.item.rating}
                          subtitle={SECTION_BY_MEDIA[p.item.media_type].label}
                        />
                      ))}
                    </Shelf>
                  </div>
                ))}
              </div>
            )}
          </HomeSection>
        );

      case "trending":
        return myId ? (
          <TrendingSection userId={myId} />
        ) : null;
    }
  }

  if (!profile) return null;

  const visible = layout.order.filter(
    (k) => !layout.hidden.has(k) && hasContent(k),
  );
  const today = new Date().toLocaleDateString(undefined, {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  return (
    <div className="pb-4 pt-10 sm:pt-12">
      <p className="text-footnote font-semibold uppercase tracking-wide text-muted">
        {today}
      </p>
      <h1 className="mt-0.5 font-display text-4xl font-bold tracking-tight text-ink">
        Up Next
      </h1>
      <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
        <button type="button" onClick={() => { setStartPickerMounted(true); setStartPickerOpen(true); }} className="min-h-11 rounded-full bg-accent-fill px-5 text-subhead font-medium text-white transition-colors hover:bg-accent-fill-hover">Help me choose</button>
        <p className="text-footnote text-muted">Something for the time and mood you’re in.</p>
        <Link href="/recap" className="min-h-11 rounded-full bg-ivory px-5 py-2.5 text-subhead font-medium text-accent">Monthly recap →</Link>
        {/* The desktop sidebar already has it. */}
        <Link href="/calendar" className="min-h-11 rounded-full bg-ivory px-5 py-2.5 text-subhead font-medium text-accent lg:hidden">Calendar</Link>
        <Link href="/diary" className="min-h-11 rounded-full bg-ivory px-5 py-2.5 text-subhead font-medium text-accent">Diary</Link>
        <button type="button" onClick={() => setWatchTonightOpen(true)} className="min-h-11 rounded-full bg-ivory px-5 text-subhead font-medium text-accent hover:bg-line">Watched tonight</button>
        {goalYear.goals?.length === 0 && (
          <button type="button" onClick={() => setGoalsOpen(true)} className="min-h-11 rounded-full bg-ivory px-5 text-subhead font-medium text-accent hover:bg-line">Set a {goalYear.year} goal</button>
        )}
      </div>

      {goalYear.goals && goalYear.goals.length > 0 && (
        <GoalsCard goals={goalYear.goals} items={goalYear.items} year={goalYear.year} onEdit={() => setGoalsOpen(true)} />
      )}
      {myId && <SteamSuggestions userId={myId} />}
      {goalsOpen && myId && goalYear.goals && (
        <GoalSheet userId={myId} year={goalYear.year} goals={goalYear.goals} onClose={() => setGoalsOpen(false)} onSaved={goalYear.reload} />
      )}

      {watchTonightOpen && <WatchTonightModal onClose={() => setWatchTonightOpen(false)} onSave={saveItem} />}

      {/* First visit only (later ones start from the cached shelves):
          placeholders instead of shelves popping in one by one. */}
      {continueItems === null || reviews === null || picks === null ? (
        <SkeletonShelves />
      ) : (
        visible.map((key) => <Fragment key={key}>{renderSection(key)}</Fragment>)
      )}

      <div className="mt-14 flex justify-center">
        <button
          type="button"
          onClick={() => {
            setEditSession((n) => n + 1);
            setEditOpen(true);
          }}
          className="min-h-11 rounded-full bg-ivory px-5 text-subhead font-medium text-accent transition-colors hover:bg-line"
        >
          Edit Up Next
        </button>
      </div>

      <EditUpNextSheet
        key={editSession}
        open={editOpen}
        order={layout.order}
        hidden={layout.hidden}
        labels={SHELF_LABELS}
        onClose={() => setEditOpen(false)}
        onSave={saveLayout}
      />

      {startPickerMounted && myId && <StartPicker key={myId} open={startPickerOpen} userId={myId} onClose={() => setStartPickerOpen(false)} onChoose={(item) => {
        setStartPickerOpen(false);
        setOpenCoverId(undefined);
        setOpenSection(SECTION_BY_MEDIA[item.media_type]);
        setOpenItem(item);
      }} />}

      <DetailModal
        item={openItem}
        section={openSection ?? SECTIONS.games}
        onClose={() => setOpenItem(null)}
        coverLayoutId={openCoverId}
        onUpdate={handleModalUpdate}
        onRemove={handleModalRemove}
      />

      <FriendItemModal
        item={openFriendPick?.item ?? null}
        profile={openFriendPick?.profile ?? EMPTY_PROFILE}
        mine={null}
        onClose={() => setOpenFriendPick(null)}
      />

      <RecommendationModal
        rec={openRec}
        onClose={() => setOpenRec(null)}
        onAdded={(key) => {
          setRecs((prev) =>
            (prev ?? []).filter(
              (r) => `${r.item.media_type}:${r.item.external_id}` !== key,
            ),
          );
          setOpenRec(null);
        }}
      />

      {myId && (
        <TopPicksPicker
          open={pickerOpen}
          items={allItems}
          initial={picks ?? []}
          userId={myId}
          month={month}
          onClose={() => setPickerOpen(false)}
          onSaved={async () => {
            setPickerOpen(false);
            await loadPicks().catch(() => {});
          }}
        />
      )}
    </div>
  );
}

function HomeSection({
  title,
  action,
  children,
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="mt-9">
      <div className="mb-3 flex min-h-11 items-center justify-between gap-3">
        <h2 className="font-display text-xl font-bold tracking-tight text-ink">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function Shelf({ children }: { children: React.ReactNode }) {
  return (
    <div className="shelf-scrollbar flex snap-x snap-proximity gap-4 overflow-x-auto pb-2">
      {children}
    </div>
  );
}

function ShelfCard({
  href,
  onClick,
  coverUrl,
  title,
  subtitle,
  ratingValue,
  coverLayoutId,
}: {
  href?: string;
  onClick?: () => void;
  coverLayoutId?: string;
  coverUrl: string | null;
  title: string;
  subtitle?: React.ReactNode;
  ratingValue?: number | null;
}) {
  const content = (
    <>
      <motion.div
        layoutId={coverLayoutId}
        className="relative aspect-[2/3] overflow-hidden rounded-xl border border-line bg-ivory shadow-[0_1px_2px_rgba(38,37,33,0.06)] transition-shadow duration-300 group-hover:shadow-[0_12px_28px_rgba(38,37,33,0.14)]"
      >
        <CoverImage
          src={coverUrl}
          title={title}
          sizes="144px"
          className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
        />
      </motion.div>
      <p className="mt-2.5 truncate px-0.5 text-sm font-medium text-ink">
        {title}
      </p>
      {ratingValue != null && (
        <div className="mt-0.5 px-0.5">
          <StarRating value={ratingValue} size={11} />
        </div>
      )}
      {subtitle && (
        <p className="mt-0.5 truncate px-0.5 text-xs text-muted">{subtitle}</p>
      )}
    </>
  );
  const className = "group block w-28 shrink-0 snap-start text-left sm:w-32";
  return href ? (
    <Link href={href} className={className} title={title}>
      {content}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={className} title={title}>
      {content}
    </button>
  );
}

function ContinueCard({
  item,
  availability,
  onOpen,
  onSave,
}: {
  item: BacklogItem;
  availability: EpisodeAvailability | null | undefined;
  onOpen: () => void;
  onSave: (
    item: BacklogItem,
    patch: UpdatePatch,
  ) => Promise<{ error: string | null }>;
}) {
  const [busy, setBusy] = useState(false);
  const episodic = item.media_type === "anime" || item.media_type === "series";
  const total =
    item.meta?.episodes && item.meta.episodes > 0 ? item.meta.episodes : null;
  const watched = item.progress ?? 0;
  const available = availability ? Math.max(0, availability.aired - watched) : 0;
  const label = episodic
    ? `${watched}${total ? ` / ${total}` : ""} episodes`
    : item.hours_played != null
      ? `${item.hours_played} hrs played`
      : item.live_service
        ? "Live service"
        : SECTION_BY_MEDIA[item.media_type].label;
  async function increment() {
    if (busy) return;
    setBusy(true);
    try {
      const result = await onSave(item, { watch: { requestId: crypto.randomUUID(), watchedOn: todayISODate(), rewatch: false,
        episodes: nextWatchEpisodes(watched, 1, null, total) } });
      if (result.error) toast("error", "Couldn't update progress. Try again.");
    } catch {
      toast("error", "Couldn't update progress. Try again.");
    } finally {
      setBusy(false);
    }
  }
  const fraction =
    episodic && total ? Math.min(1, Math.max(0, watched / total)) : null;
  const caughtUp = total != null && watched >= total;

  // TV-app "Up Next" card: landscape, the poster over a blurred wash of
  // itself, progress along the bottom, +1 right on the artwork.
  return (
    <div className="group relative aspect-video w-72 shrink-0 snap-start overflow-hidden rounded-xl bg-ink shadow-[0_2px_10px_rgba(0,0,0,0.18)] sm:w-80">
      <button
        type="button"
        onClick={onOpen}
        aria-label={`Open ${item.title}`}
        className="absolute inset-0 z-10 rounded-xl focus-visible:outline-offset-4"
      />
      {item.cover_url && (
        <Image
          src={item.cover_url}
          alt=""
          aria-hidden
          fill
          sizes="320px"
          className="scale-125 object-cover opacity-80 blur-xl saturate-150"
        />
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-black/5" />
      <div className="absolute inset-3 flex gap-3.5">
        <motion.div
          layoutId={shelfCoverId("continue", item.id)}
          className="relative aspect-[2/3] h-full shrink-0 overflow-hidden rounded-md bg-ivory shadow-[0_8px_20px_rgba(0,0,0,0.35)]"
        >
          <CoverImage src={item.cover_url} title={item.title} sizes="96px" />
        </motion.div>
        <div className="flex min-w-0 flex-1 flex-col justify-end pr-8 text-white">
        <p className="line-clamp-2 text-subhead font-semibold leading-snug">
          {item.title}
        </p>
        <p className="mt-0.5 text-footnote tabular-nums text-white/75">{label}</p>
        {available > 0 && <p className="mt-1 text-caption2 font-semibold text-white">{available} {available === 1 ? "episode" : "episodes"} available</p>}
        {fraction != null && (
          <span className="mt-2 block h-1 overflow-hidden rounded-full bg-white/30">
            <span
              className="block h-full rounded-full bg-white"
              style={{ width: `${Math.max(fraction * 100, 3)}%` }}
            />
          </span>
        )}
        </div>
      </div>
      {episodic && (
        <button
          type="button"
          disabled={busy || caughtUp}
          onClick={increment}
          aria-label={
            caughtUp
              ? `${item.title}: caught up`
              : `+1 episode watched for ${item.title}`
          }
          className="absolute right-2 top-2 z-20 flex h-11 w-11 items-center justify-center rounded-full disabled:opacity-60"
        >
          <span className="flex h-8 min-w-8 items-center justify-center rounded-full bg-white/25 px-2 text-footnote font-semibold text-white backdrop-blur-md transition-colors hover:bg-white/40">
            {busy ? "…" : caughtUp ? "✓" : "+1"}
          </span>
        </button>
      )}
    </div>
  );
}

/** Caught up, more on the way: when the next episode lands. */
function WaitingCard({
  item,
  availability,
  onOpen,
}: {
  item: BacklogItem;
  availability: EpisodeAvailability | null | undefined;
  onOpen: () => void;
}) {
  const when = formatNextAir(availability?.nextAirAt ?? null);
  const watched = item.progress ?? 0;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-64 shrink-0 snap-start items-center gap-3.5 rounded-xl border border-line bg-surface p-3 text-left transition-colors hover:border-line-strong"
    >
      <motion.div
        layoutId={shelfCoverId("waiting", item.id)}
        className="relative h-24 w-16 shrink-0 overflow-hidden rounded-lg bg-ivory"
      >
        <CoverImage src={item.cover_url} title={item.title} sizes="64px" />
      </motion.div>
      <div className="min-w-0">
        <p className="line-clamp-2 text-subhead font-medium leading-snug text-ink">
          {item.title}
        </p>
        {when ? (
          <>
            <p className="mt-1.5 text-footnote text-muted">
              Episode {watched + 1}
            </p>
            <p className="text-subhead font-semibold text-ink">{when}</p>
          </>
        ) : (
          <>
            <p className="mt-1.5 text-footnote text-muted">
              Caught up · {watched} {watched === 1 ? "episode" : "episodes"}
            </p>
            <p className="text-subhead font-semibold text-ink">No date yet</p>
          </>
        )}
      </div>
    </button>
  );
}

/** Caught up on a show that's over: nothing left but to call it done. */
function EndedCard({
  item,
  onOpen,
  onComplete,
}: {
  item: BacklogItem;
  onOpen: () => void;
  onComplete: () => Promise<{ error: string | null }>;
}) {
  const [busy, setBusy] = useState(false);
  const watched = item.progress ?? 0;
  return (
    <div className="relative flex w-64 shrink-0 snap-start items-center gap-3.5 rounded-xl border border-line bg-surface p-3 transition-colors hover:border-line-strong">
      <button
        type="button"
        onClick={onOpen}
        aria-label={`Open ${item.title}`}
        className="absolute inset-0 rounded-xl"
      />
      <motion.div
        layoutId={shelfCoverId("ended", item.id)}
        className="pointer-events-none relative h-24 w-16 shrink-0 overflow-hidden rounded-lg bg-ivory"
      >
        <CoverImage src={item.cover_url} title={item.title} sizes="64px" />
      </motion.div>
      <div className="pointer-events-none min-w-0">
        <p className="line-clamp-2 text-subhead font-medium leading-snug text-ink">
          {item.title}
        </p>
        <p className="mt-1 text-footnote text-muted">
          {watched === 1 ? "1 episode watched" : `All ${watched} episodes watched`}
        </p>
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await onComplete();
            } finally {
              setBusy(false);
            }
          }}
          className="pointer-events-auto relative mt-2 inline-flex min-h-11 items-center rounded-full bg-accent-fill px-3.5 text-footnote font-semibold text-white transition-colors hover:bg-accent-fill-hover disabled:opacity-60"
        >
          {busy ? "Saving…" : "Mark completed"}
        </button>
      </div>
    </div>
  );
}
