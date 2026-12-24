"use client";
import { useEpisodesMany } from "@/lib/use-episodes";
import { formatNextAir, splitUpNext } from "@/lib/up-next";
import type { EpisodeAvailability } from "@/lib/episode-data";

import Link from "next/link";
import dynamic from "next/dynamic";
import { Fragment, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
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
import { asLastKnown } from "@/lib/item-notes";
import { SECTION_BY_MEDIA, SECTIONS, type Section } from "@/lib/sections";
import { toast } from "@/lib/toast-bus";
import { removeWithUndo, saveWithUndo } from "@/lib/undo";
import { undoPatchFor } from "@/lib/quick-edit";
import { todayISODate } from "@/lib/format";
import { nextWatchEpisodes } from "@/lib/watch-history";
import type { BacklogItem, Profile } from "@/lib/types";
import { Avatar } from "./Avatar";
import { TITLE_DROPS, TRAILING_DROPS } from "./page-title";
import { CoverImage } from "./CoverImage";
import { DetailModal } from "./DetailModal";
import { ShelfCard } from "./ShelfCard";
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
import { ListRow, SectionHeading } from "./ui/List";
import { PageHeader, useIsDesktop } from "./ui/PageHeader";
import { BookIcon, CalendarIcon, ChevronRightIcon, ClockIcon, PlusIcon } from "./icons";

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

/** The shelves as this device keeps them: notes on them are only last-known. */
function asDeviceCopy(cache: UpNextCache): UpNextCache {
  return {
    ...cache,
    continueItems: asLastKnown(cache.continueItems),
    reviews: asLastKnown(cache.reviews),
    picks: cache.picks?.map((p) => ({ ...p, item: asLastKnown([p.item])[0] })) ?? null,
  };
}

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
    const saved = readUserCache<UpNextCache>("upnext:2", myId);
    const c = saved && asDeviceCopy(saved);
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
    writeUserCache("upnext:2", myId, asDeviceCopy({
      month,
      continueItems,
      reviews,
      recs,
      picks,
      friendPicks,
    }));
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
    if (result.savedNote) patchLocalItem(item.id, result.savedNote);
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
            <Shelf width="continue">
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
              <Link href="/calendar" className="btn-plain">
                See calendar
                <ChevronRightIcon aria-hidden className="h-4 w-4" />
              </Link>
            }
          >
            <RowShelf>
              {upNext.waiting.map((item) => (
                <WaitingCard
                  key={item.id}
                  item={item}
                  availability={episodes[item.id]}
                  onOpen={() => openItemModal(item, "waiting")}
                />
              ))}
            </RowShelf>
          </HomeSection>
        ) : null;

      case "ended":
        return upNext.ended.length > 0 ? (
          <HomeSection title="Finished Airing">
            <RowShelf>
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
            </RowShelf>
          </HomeSection>
        ) : null;

      case "reviews":
        return reviews && reviews.length > 0 ? (
          <HomeSection title="Recent Reviews">
            <Shelf width="review">
              {reviews.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => openItemModal(item, "reviews")}
                  className="flex items-start gap-3 rounded-group bg-group p-4 text-left transition-opacity active:opacity-70 forced-colors:border"
                >
                  <motion.div
                    layoutId={shelfCoverId("reviews", item.id)}
                    className="relative h-21 w-14 shrink-0 overflow-hidden rounded-thumb shadow-poster"
                  >
                    <CoverImage
                      src={item.cover_url}
                      title={item.title}
                      sizes="56px"
                    />
                  </motion.div>
                  <div className="min-w-0">
                    <p className="truncate text-subhead font-semibold text-ink">
                      {item.title}
                    </p>
                    {item.rating != null && (
                      <div className="mt-0.5">
                        <StarRating value={item.rating} size={12} />
                      </div>
                    )}
                    <p className="mt-1 line-clamp-3 text-subhead leading-5 text-body">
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
              <Link href="/friends" className="btn-plain">
                See All
                <ChevronRightIcon aria-hidden className="h-4 w-4" />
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
                  className="btn-plain"
                >
                  Edit
                </button>
              ) : null
            }
          >
            {picks == null ? null : picks.length === 0 ? (
              <div className="list-group">
                <ListRow
                  icon={<PlusIcon />}
                  title="Choose up to 5 favourites to feature this month"
                  onClick={openPicker}
                />
              </div>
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
              <div className="mt-5 space-y-5">
                {friendPicks.map((f) => (
                  <div key={f.profile.id}>
                    <Link
                      href={`/friends/${f.profile.username}`}
                      className="btn-plain mb-3 max-w-full gap-2 text-subhead font-semibold lg:text-subhead"
                    >
                      <Avatar profile={f.profile} size={24} />
                      <span className="truncate">{f.profile.display_name}</span>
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
        return myId ? <TrendingSection userId={myId} /> : null;
    }
  }

  const desktop = useIsDesktop();
  const hintId = useId();

  if (!profile) return null;

  const visible = layout.order.filter(
    (k) => !layout.hidden.has(k) && hasContent(k),
  );
  const today = new Date().toLocaleDateString(undefined, {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  // First visit only (later ones start from the cached shelves): a
  // placeholder instead of shelves popping in one by one.
  const loading = continueItems === null || reviews === null || picks === null;
  // With every shelf hidden or empty, the side column has the page to itself.
  const alone = desktop && !loading && visible.length === 0;
  const shelf = (key: SectionKey) => <Fragment key={key}>{renderSection(key)}</Fragment>;

  const buttons = (
    <>
      <button
        type="button"
        aria-describedby={hintId}
        onClick={() => { setStartPickerMounted(true); setStartPickerOpen(true); }}
        className="btn btn-prominent flex-1 max-sm:px-2 max-[359px]:text-subhead sm:flex-none"
      >
        Help me choose
      </button>
      <button type="button" onClick={() => setWatchTonightOpen(true)} className="btn flex-1 max-sm:px-2 max-[359px]:text-subhead sm:flex-none">
        Watched tonight
      </button>
    </>
  );
  const hint = "Something for the time and mood you’re in.";

  const goals = goalYear.goals && goalYear.goals.length > 0 && (
    <GoalsCard goals={goalYear.goals} items={goalYear.items} year={goalYear.year} onEdit={() => setGoalsOpen(true)} />
  );
  const links = (
    <nav aria-label="More from Up Next" className={`${SECTION_GAP} lg:mt-6`}>
      <div className="list-group">
        {/* The desktop sidebar already has it. */}
        {!desktop && <ListRow icon={<CalendarIcon />} title="Calendar" href="/calendar" opens />}
        <ListRow icon={<BookIcon />} title="Diary" href="/diary" opens />
        <ListRow icon={<ClockIcon />} title="Monthly recap" href="/recap" opens />
        {goalYear.goals?.length === 0 && (
          <ListRow icon={<PlusIcon />} title={`Set a ${goalYear.year} goal`} onClick={() => setGoalsOpen(true)} opens />
        )}
      </div>
    </nav>
  );

  // The person's own order runs straight down the page. The parts that aren't
  // shelves keep fixed places in it: the buttons after the first shelf, the
  // goals and links after the second. On desktop those sit beside the first
  // two shelves instead, and the rest run the full width below.
  return (
    <div className={`pb-4 ${TITLE_DROPS}`}>
      <PageHeader title="Up Next" eyebrow={today} actions={desktop ? buttons : undefined}>
        {desktop && <p id={hintId} className="type-footnote mt-1.5 text-right">{hint}</p>}
      </PageHeader>

      {/* The side column drops below when large text leaves no room beside it. */}
      <div className="lg:-mt-3 lg:flex lg:flex-wrap lg:items-start lg:gap-x-8">
        <div className={`min-w-0 max-lg:[&>section:first-child]:mt-5 lg:[&>section:first-child]:mt-6 ${alone ? "hidden" : "lg:flex-[1_1_22rem]"}`}>
          {loading ? <SkeletonShelves rows={1} /> : visible.slice(0, 1).map(shelf)}
          {!desktop && (
            <div className="mt-3.5">
              <div className="flex flex-wrap gap-2">{buttons}</div>
              <p id={hintId} className="type-footnote mt-2 text-center sm:text-left">{hint}</p>
            </div>
          )}
          {!loading && visible.slice(1, 2).map(shelf)}
        </div>
        <div className={`min-w-0 lg:[&>:first-child]:mt-6 ${alone ? "w-full max-w-[41rem]" : "lg:w-72 lg:max-w-full"}`}>
          {desktop ? <>{goals}{links}</> : <>{links}{goals}</>}
          {myId && <SteamSuggestions userId={myId} />}
        </div>
      </div>
      {!loading && visible.slice(2).map(shelf)}

      <div className="mt-9 flex justify-center">
        <button
          type="button"
          onClick={() => {
            setEditSession((n) => n + 1);
            setEditOpen(true);
          }}
          className="btn"
        >
          Edit Up Next
        </button>
      </div>

      {goalsOpen && myId && goalYear.goals && (
        <GoalSheet userId={myId} year={goalYear.year} goals={goalYear.goals} onClose={() => setGoalsOpen(false)} onSaved={goalYear.reload} />
      )}

      {watchTonightOpen && <WatchTonightModal onClose={() => setWatchTonightOpen(false)} onSave={saveItem} />}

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

/** Space above a block: 28 px, 36 on desktop. */
const SECTION_GAP = "mt-7 lg:mt-9";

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
    <section className={SECTION_GAP}>
      <SectionHeading trailing={action} className={TRAILING_DROPS}>{title}</SectionHeading>
      {children}
    </section>
  );
}

/** Item widths; the wide ones shrink on the narrowest phones so the next one peeks. */
const SHELF_WIDTH = {
  poster: "",
  continue: "[--shelf-w:12.5rem] lg:[--shelf-w:11.5rem]",
  review: "[--shelf-w:min(18.75rem,100vw-4rem)]",
  rows: "[--shelf-w:min(20.375rem,100vw-4rem)] lg:[--shelf-w:18.5rem]",
};

function Shelf({
  width = "poster",
  children,
}: {
  width?: keyof typeof SHELF_WIDTH;
  children: React.ReactNode;
}) {
  return <div className={`shelf ${SHELF_WIDTH[width]}`}>{children}</div>;
}

/** Rows in columns of three, so ten titles still take one screen. */
function RowShelf({ children }: { children: React.ReactNode[] }) {
  const columns: React.ReactNode[][] = [];
  for (let i = 0; i < children.length; i += 3) columns.push(children.slice(i, i + 3));
  if (columns.length === 1) return <div className="list-group">{children}</div>;
  return (
    <div className={`shelf items-start ${SHELF_WIDTH.rows}`}>
      {columns.map((rows, i) => (
        <div key={i} className="list-group">{rows}</div>
      ))}
    </div>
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

  return (
    <div className="group relative">
      <button
        type="button"
        onClick={onOpen}
        aria-label={`Open ${item.title}`}
        className="absolute inset-0 z-10 rounded-poster-lg"
      />
      <motion.div
        layoutId={shelfCoverId("continue", item.id)}
        className="relative aspect-[2/3] overflow-hidden rounded-poster-lg shadow-poster transition-shadow duration-200 group-hover:shadow-float"
      >
        <CoverImage src={item.cover_url} title={item.title} sizes="200px" />
        {fraction != null && (
          <span className="absolute inset-x-2 bottom-2 h-1 overflow-hidden rounded-full bg-white/35 backdrop-blur">
            <span
              className="block h-full rounded-full bg-white"
              style={{ width: `${Math.max(fraction * 100, 3)}%` }}
            />
          </span>
        )}
      </motion.div>
      <p className="mt-2.5 truncate text-[1.0625rem] font-semibold leading-[1.375rem] text-ink lg:text-subhead lg:leading-5">
        {item.title}
      </p>
      <div className={`type-secondary ${episodic ? "min-h-10 pr-13 lg:min-h-9 lg:pr-10" : ""}`}>
        <p className="truncate tabular-nums">{label}</p>
        {available > 0 && <p className="truncate">{available} {available === 1 ? "episode" : "episodes"} available</p>}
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
          className="btn-round absolute bottom-0 right-0 z-20 text-subhead font-semibold tabular-nums lg:text-footnote"
        >
          {busy ? "…" : caughtUp ? "✓" : "+1"}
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
    <button type="button" onClick={onOpen} className="list-row list-row-poster flex-wrap">
      <RowCover shelf="waiting" item={item} />
      <span className="min-w-0 flex-[1_1_4rem]">
        <span className="line-clamp-2 font-semibold">{item.title}</span>
        <span className="type-secondary block">
          {when
            ? `Episode ${watched + 1}`
            : `Caught up · ${watched} ${watched === 1 ? "episode" : "episodes"}`}
        </span>
      </span>
      <span className="ml-auto max-w-[45%] shrink-0 text-right font-semibold">{when ?? "No date yet"}</span>
    </button>
  );
}

function RowCover({ shelf, item }: { shelf: SectionKey; item: BacklogItem }) {
  return (
    <motion.span
      layoutId={shelfCoverId(shelf, item.id)}
      className="relative h-15 w-10 shrink-0 overflow-hidden rounded-thumb shadow-poster"
    >
      <CoverImage src={item.cover_url} title={item.title} sizes="40px" />
    </motion.span>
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
    <div className="list-row list-row-poster hover:bg-(--fill-soft)">
      <button
        type="button"
        onClick={onOpen}
        aria-label={`Open ${item.title}`}
        className="absolute inset-0 rounded-group focus-visible:-outline-offset-3"
      />
      <RowCover shelf="ended" item={item} />
      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 font-semibold">{item.title}</p>
        <p className="type-secondary">
          {watched === 1 ? "1 episode watched" : `All ${watched} episodes watched`}
        </p>
      </div>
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
        className="btn min-h-8.5 px-3 text-footnote after:absolute after:-inset-y-1.5 after:inset-x-0 lg:min-h-7 lg:text-footnote"
      >
        {busy ? "Saving…" : "Mark completed"}
      </button>
    </div>
  );
}
