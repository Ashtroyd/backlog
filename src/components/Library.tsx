"use client";

import { useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import {
  SECTIONS,
  SECTION_SLUGS,
  STATUS_ORDER,
  statusLabel,
  type SectionSlug,
} from "@/lib/sections";
import { useBacklog, type UpdatePatch } from "@/lib/backlog-store";
import type { BacklogItem, ItemStatus } from "@/lib/types";
import { AddModal } from "./AddModal";
import { DetailModal } from "./DetailModal";
import { ImportModal } from "./ImportModal";
import { importExclusion } from "@/lib/import-cleanup";
import { toast } from "@/lib/toast-bus";
import { ItemCard } from "./ItemCard";
import { Tick } from "./Tick";
import { PullDown, SearchField, WordFilter } from "./ui/Controls";
import { EmptyState, Notice } from "./ui/Feedback";
import { PageHeader, useIsDesktop } from "./ui/PageHeader";
import { SegmentedNav } from "./SegmentedNav";
import { TITLE_DROPS } from "./page-title";
import { POSTER_GRID } from "./friends/parts";
import { CoverImage } from "./CoverImage";
import { StarRating } from "./StarRating";
import { lastPlayedByItem, sortByRecentPlay } from "@/lib/steam-sync";
import { useSteamPlayed } from "@/lib/use-steam-played";
import { rememberSection } from "@/lib/last-section";
import { onAddTitle } from "@/lib/shortcut-bus";
import {
  CheckIcon,
  ChevronRightIcon,
  EllipsisIcon,
  PinIcon,
  PlusIcon,
  PlayIcon,
  ShuffleIcon,
  TrashIcon,
  UploadIcon,
} from "./icons";
import { SwipeRow, type SwipeAction } from "./SwipeRow";
import { todayISODate } from "@/lib/format";
import { PopoverMenu, useMenu } from "./PopoverMenu";
import { removeWithUndo, saveWithUndo } from "@/lib/undo";
import { surprisePick, undoPatchFor } from "@/lib/quick-edit";
import { nextWatchEpisodes } from "@/lib/watch-history";

/** Sections with a bulk-import source (Steam, MyAnimeList, AniList, Letterboxd, CSV). */
const IMPORTABLE_MEDIA_TYPES = new Set(["game", "anime", "movie", "series"]);

type Filter = "all" | ItemStatus;
type Sort = "played" | "added" | "rating" | "title" | "release";

const SCOPES: { value: string; label: string; gameOnly?: boolean }[] = [
  { value: "all", label: "All Titles" },
  { value: "favourites", label: "Favourites" },
  { value: "active", label: "Playing · Excluding Live Service", gameOnly: true },
  { value: "live", label: "Live Service", gameOnly: true },
  { value: "cleanup", label: "Playtests & Utilities", gameOnly: true },
];

const SORTS: { value: Sort; label: string }[] = [
  // Games with Steam linked only (and the default there).
  { value: "played", label: "Recently played or added" },
  { value: "added", label: "Recently added" },
  { value: "rating", label: "Highest rated" },
  { value: "title", label: "Title A–Z" },
  { value: "release", label: "Release year" },
];

function sortItems(list: BacklogItem[], sort: Sort, played: Map<string, string>): BacklogItem[] {
  const out = [...list];
  switch (sort) {
    case "played":
      return sortByRecentPlay(out, played);
    case "rating":
      out.sort((a, b) => (b.rating ?? -1) - (a.rating ?? -1));
      break;
    case "title":
      out.sort((a, b) => a.title.localeCompare(b.title));
      break;
    case "release":
      out.sort((a, b) => (b.release_year ?? -1) - (a.release_year ?? -1));
      break;
    default:
      break; // "added": server order (created_at desc)
  }
  return out;
}

/** Posters, and the grey shapes that stand in for them. */
const GRID = `mt-3 ${POSTER_GRID} lg:mt-4 xl:[--cols:6]`;

export default function Library({
  section: slug,
  initialItemId,
}: {
  section: SectionSlug;
  initialItemId?: string;
}) {
  const section = SECTIONS[slug];
  // The Library tab reopens whichever type you last had open.
  useEffect(() => rememberSection(slug), [slug]);
  const router = useRouter();
  const pathname = usePathname();
  const {
    items: loadedItems,
    ready,
    loadError,
    add,
    bulkAdd,
    update,
    remove,
    applyDetails,
  } = useBacklog(section.mediaType);
  // Titles removed but still inside their Undo window: hidden here, deleted
  // for real only once the window closes.
  const [pendingRemoval, setPendingRemoval] = useState<Set<string>>(
    () => new Set(),
  );
  const items = useMemo(
    () => loadedItems.filter((i) => !pendingRemoval.has(i.id)),
    [loadedItems, pendingRemoval],
  );
  const params = useSearchParams();
  const rawFilter = params.get("status") ?? "all";
  const filter: Filter = STATUS_ORDER.includes(rawFilter as ItemStatus)
    ? (rawFilter as ItemStatus)
    : "all";
  const query = params.get("q") ?? "";
  const rawSort = params.get("sort");
  const steamPlayed = useSteamPlayed(section.mediaType === "game");
  const played = useMemo(() => lastPlayedByItem(steamPlayed, items), [steamPlayed, items]);
  const defaultSort: Sort = steamPlayed.length ? "played" : "added";
  const sorts = SORTS.filter((s) => s.value !== "played" || steamPlayed.length > 0);
  const sort: Sort = sorts.some((s) => s.value === rawSort)
    ? (rawSort as Sort)
    : defaultSort;
  const view = params.get("view") === "list" ? "list" : "grid";
  const scope = params.get("scope") ?? "all";
  const [selecting, setSelecting] = useState(false);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [bulkStatus, setBulkStatus] = useState<ItemStatus>("backlog");
  const [bulkBusy, setBulkBusy] = useState(false);

  function setParam(key: string, value: string, defaultValue = "") {
    const next = new URLSearchParams(window.location.search);
    if (value === defaultValue) next.delete(key);
    else next.set(key, value);
    window.history.replaceState(
      null,
      "",
      `${pathname}${next.size ? `?${next}` : ""}`,
    );
    setChecked(new Set());
  }
  const setFilter = (value: Filter) => setParam("status", value, "all");
  const setQuery = (value: string) => setParam("q", value);
  const setSort = (value: Sort) => setParam("sort", value, defaultSort);

  function toggleItem(id: string) {
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function applyBulkStatus() {
    if (bulkBusy || !checked.size) return;
    setBulkBusy(true);
    let saved = 0;
    const failed = new Set<string>();
    for (const id of checked) {
      try {
        const result = await update(id, { status: bulkStatus });
        if (result.error) failed.add(id);
        else saved++;
      } catch {
        failed.add(id);
      }
    }
    setChecked(failed);
    setBulkBusy(false);
    toast(
      failed.size ? "error" : "success",
      failed.size
        ? `${saved} updated; ${failed.size} couldn't save. Retry the selected titles.`
        : `Updated ${saved} titles.`,
    );
  }
  const viewMenu = useMenu();
  const desktop = useIsDesktop();
  /** Remove now, with an Undo toast — no confirmation dialog. */
  function removeTitle(item: BacklogItem) {
    const setPending = (on: boolean) =>
      setPendingRemoval((prev) => {
        const next = new Set(prev);
        if (on) next.add(item.id);
        else next.delete(item.id);
        return next;
      });
    removeWithUndo({
      message: `Removed ${item.title}`,
      hide: () => setPending(true),
      restore: () => setPending(false),
      commit: async () => {
        const result = await remove(item.id);
        setPending(false);
        return result;
      },
    });
  }
  /** One-swipe save from the list view, with Undo; failures surface as a toast. */
  async function quickSave(
    item: BacklogItem,
    patch: UpdatePatch,
    message: string,
    undo: UpdatePatch = undoPatchFor(item, patch),
  ) {
    await saveWithUndo({
      message,
      save: (p: UpdatePatch) => update(item.id, p),
      patch,
      undo,
    });
  }

  /** The swipe-right action for a list row: whatever comes next for it. */
  function nextStep(item: BacklogItem): SwipeAction | null {
    const episodic = section.mediaType === "series" || section.mediaType === "anime";
    if (item.status === "in_progress") {
      if (item.live_service) return null;
      const total = item.meta?.episodes;
      const watched = item.progress ?? 0;
      if (episodic && !(total != null && watched >= total)) {
        return {
          label: "+1 Ep",
          icon: <PlusIcon className="h-5 w-5" />,
          tone: "accent",
          onAction: () => {
            const requestId = crypto.randomUUID();
            void quickSave(
              item,
              {
                watch: {
                  requestId,
                  watchedOn: todayISODate(),
                  rewatch: false,
                  episodes: nextWatchEpisodes(watched, 1, null, total ?? null),
                },
              },
              `${item.title} · episode ${watched + 1}`,
              { undoWatch: requestId },
            );
          },
        };
      }
      return {
        label: "Done",
        icon: <CheckIcon className="h-5 w-5" />,
        tone: "accent",
        onAction: () =>
          void quickSave(item, { status: "completed" }, `${item.title} · Completed`),
      };
    }
    if (item.status === "completed") return null;
    return {
      label: "Start",
      icon: <PlayIcon className="h-5 w-5" />,
      tone: "accent",
      onAction: () =>
        void quickSave(
          item,
          {
            status: "in_progress",
            ...(item.started_at ? {} : { started_at: todayISODate() }),
          },
          `${item.title} · ${statusLabel("in_progress", section)}`,
        ),
    };
  }

  /** DetailModal's Remove: same Undo flow, keyed by id. */
  async function removeById(id: string) {
    const item = loadedItems.find((i) => i.id === id);
    if (item) removeTitle(item);
    return { error: null };
  }
  const [addOpen, setAddOpen] = useState(false);
  // N (see KeyboardShortcuts) opens this section's Add sheet.
  useEffect(() => onAddTitle(() => setAddOpen(true)), []);
  const [importOpen, setImportOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(
    () => initialItemId ?? (typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("item") : null),
  );
  // Online navigation can reuse this component with a different server prop.
  const [lastInitialId, setLastInitialId] = useState(initialItemId);
  if (initialItemId !== lastInitialId) {
    setLastInitialId(initialItemId);
    setSelectedId(initialItemId ?? null);
  }

  function closeDetail() {
    setSelectedId(null);
    if (new URLSearchParams(window.location.search).has("item")) {
      const next = new URLSearchParams(window.location.search);
      next.delete("item");
      const url = `${pathname}${next.size ? `?${next}` : ""}`;
      if (navigator.onLine) router.replace(url, { scroll: false });
      else window.history.replaceState(null, "", url);
    }
  }

  const counts = useMemo(() => {
    const c: Record<Filter, number> = {
      all: items.length,
      backlog: 0,
      in_progress: 0,
      completed: 0,
      dropped: 0,
      on_hold: 0,
    };
    for (const it of items) c[it.status]++;
    return c;
  }, [items]);

  const q = query.trim().toLowerCase();
  const visible = sortItems(
    items
      .filter((i) => filter === "all" || i.status === filter)
      .filter((i) => !q || i.title.toLowerCase().includes(q))
      .filter((i) =>
        scope === "favourites"
          ? i.is_favorite
          : section.mediaType !== "game"
            ? true
            : scope === "active"
              ? i.status === "in_progress" && !i.live_service
              : scope === "live"
                ? i.live_service
                : scope === "cleanup"
                  ? importExclusion(i.title) != null
                  : true,
      ),
    sort,
    played,
  );
  const selected = items.find((i) => i.id === selectedId) ?? null;
  const filters: Filter[] = ["all", ...STATUS_ORDER];

  const pinned = useMemo(
    () =>
      items
        .filter((i) => i.pinned_at != null)
        .sort((a, b) =>
          (b.pinned_at as string).localeCompare(a.pinned_at as string),
        ),
    [items],
  );

  const typeSwitch = (
    <SegmentedNav
      id="library"
      label="Library type"
      segments={SECTION_SLUGS.map((s) => ({
        href: `/${s}`,
        label: SECTIONS[s].label,
        active: s === slug,
      }))}
    />
  );
  const searchLabel = `Search your ${section.label.toLowerCase()}`;
  // Kept while loading too, so nothing jumps when the titles arrive.
  const searchField = (!ready || items.length > 0) && (
    <SearchField
      type="search"
      value={query}
      disabled={bulkBusy}
      onValueChange={setQuery}
      placeholder={searchLabel}
      aria-label={searchLabel}
      className="[&>input::-webkit-search-cancel-button]:hidden"
    />
  );
  const viewButton = (
    <button
      type="button"
      aria-label="View options"
      title="View options"
      aria-haspopup="menu"
      aria-expanded={viewMenu.open}
      disabled={bulkBusy}
      onClick={(e) => viewMenu.openFrom(e.currentTarget, "right")}
      className="btn-round"
    >
      <EllipsisIcon aria-hidden />
    </button>
  );
  const allVisibleChecked = visible.length > 0 && visible.every((i) => checked.has(i.id));
  const selectVisible = (
    <button
      type="button"
      onClick={() => setChecked(allVisibleChecked ? new Set() : new Set(visible.map((i) => i.id)))}
      className="btn-plain"
    >
      {allVisibleChecked ? "Deselect all" : "Select visible"}
    </button>
  );
  const selectedCount = (
    <span aria-live="polite" className="type-footnote whitespace-nowrap tabular-nums">
      {checked.size} selected
    </span>
  );
  const applyStatus = (
    <>
      <PullDown
        aria-label="Status for selected titles"
        value={bulkStatus}
        onChange={(e) => setBulkStatus(e.target.value as ItemStatus)}
      >
        {STATUS_ORDER.map((status) => (
          <option key={status} value={status}>
            {statusLabel(status, section)}
          </option>
        ))}
      </PullDown>
      <button
        type="button"
        onClick={applyBulkStatus}
        disabled={!checked.size || bulkBusy}
        className="btn btn-prominent"
      >
        {bulkBusy ? "Updating…" : "Apply status"}
      </button>
    </>
  );
  const totals =
    items.length > 0 &&
    `${items.length} title${items.length === 1 ? "" : "s"} · ${counts.completed} completed`;

  return (
    <div className={`${TITLE_DROPS} ${selecting ? "max-lg:pb-12" : ""}`}>
      <PageHeader
        title="Library"
        toolbar={<div className="min-w-0 max-w-75 flex-[1_1_13rem]">{typeSwitch}</div>}
        actions={
          !desktop ? (
            <button
              type="button"
              onClick={() => setAddOpen(true)}
              aria-label={`Add ${section.singular}`}
              title={`Add ${section.singular}`}
              className="btn-round text-accent-icon"
            >
              <PlusIcon aria-hidden />
            </button>
          ) : selecting ? (
            <>
              <fieldset disabled={bulkBusy} className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 text-sm">
                {selectVisible}
                <span className="max-xl:hidden">{selectedCount}</span>
                {applyStatus}
              </fieldset>
              {viewButton}
            </>
          ) : (
            <>
              {searchField && <div className="w-44 min-w-0 xl:w-55">{searchField}</div>}
              {viewButton}
              <button
                type="button"
                onClick={() => setAddOpen(true)}
                // An empty library has its own filled button further down.
                className={`btn ${ready && items.length === 0 ? "" : "btn-prominent"}`}
              >
                <PlusIcon aria-hidden className="h-4 w-4" />
                Add {section.singular}
              </button>
            </>
          )
        }
      />
      <h2 className="sr-only">{section.label}</h2>
      {!desktop && (
        <>
          <div className="mt-3">{typeSwitch}</div>
          <div className="mt-3 flex items-center justify-end gap-2">
            {searchField}
            {viewButton}
          </div>
        </>
      )}

      <PopoverMenu
        anchor={viewMenu.anchor}
        onClose={viewMenu.close}
        label="View options"
        sections={[
          [
            {
              label: "Surprise Me",
              icon: <ShuffleIcon className="h-[18px] w-[18px]" />,
              disabled: visible.length === 0,
              onSelect: () => {
                const pick = surprisePick(visible);
                if (pick) setSelectedId(pick.id);
              },
            },
          ],
          sorts.map((o) => ({
            label: o.label,
            checked: sort === o.value,
            onSelect: () => setSort(o.value),
          })),
          SCOPES.filter((o) => !o.gameOnly || section.mediaType === "game").map(
            (o) => ({
              label: o.label,
              checked: scope === o.value,
              onSelect: () => setParam("scope", o.value, "all"),
            }),
          ),
          (["grid", "list"] as const).map((v) => ({
            label: v === "grid" ? "View as Grid" : "View as List",
            checked: view === v,
            onSelect: () => setParam("view", v, "grid"),
          })),
          [
            {
              label: selecting ? "Done Selecting" : "Select Titles",
              disabled: items.length === 0,
              onSelect: () => {
                setSelecting(!selecting);
                setChecked(new Set());
              },
            },
            ...(IMPORTABLE_MEDIA_TYPES.has(section.mediaType)
              ? [
                  {
                    label: "Import…",
                    icon: <UploadIcon className="h-[18px] w-[18px]" />,
                    onSelect: () => setImportOpen(true),
                  },
                ]
              : []),
          ],
        ]}
      />

      {pinned.length > 0 && (
        <div className="mt-5">
          <h2 className="type-body mb-2 flex items-center gap-1.5 font-semibold text-ink">
            <PinIcon aria-hidden className="h-3.5 w-3.5 text-muted" />
            Up Next
          </h2>
          <div className="shelf [--shelf-w:13.75rem] lg:gap-3">
            {pinned.map((item, i) => (
              <ItemCard
                key={item.id}
                layout="row"
                item={item}
                section={section}
                index={i}
                onClick={() => setSelectedId(item.id)}
                onUpdate={update}
                onRemove={removeTitle}
                sharedCover={false}
              />
            ))}
          </div>
        </div>
      )}

      {loadError && (
        <Notice kind="error" className="mt-5">
          {loadError}
        </Notice>
      )}

      {(!ready || items.length > 0) && (
        <div className="mt-3 flex min-h-11 items-center gap-x-4 gap-y-2 lg:mt-4 lg:min-h-8 lg:flex-wrap">
          {ready && (
            <fieldset disabled={bulkBusy} className="min-w-0 flex-1 lg:basis-90">
              <WordFilter
                label="Status"
                options={filters.map((f) => ({
                  value: f,
                  label: f === "all" ? "All" : statusLabel(f, section),
                  count: counts[f],
                }))}
                value={filter}
                onChange={setFilter}
              />
            </fieldset>
          )}
          {/* Choosing titles takes the toolbar, so search moves down here. */}
          {desktop && selecting && (
            <>
              <span className="xl:hidden">{selectedCount}</span>
              <div className="w-40 shrink-0 xl:w-55">{searchField}</div>
            </>
          )}
          {desktop && ready && !selecting && (
            <p className="shrink-0 text-footnote tabular-nums text-muted">{totals}</p>
          )}
        </div>
      )}

      {selecting && !desktop && (
        <>
          {/* Takes the tab bar's place until you're done. */}
          <style>{`nav.fixed[aria-label="Main"]{display:none}`}</style>
          <fieldset
            disabled={bulkBusy}
            className="glass fixed inset-x-4 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-30 mx-auto max-w-[27.5rem] rounded-[1.75rem] p-2 pl-4"
          >
            <div className="flex min-h-8 items-center justify-between gap-3 pr-2">
              {selectVisible}
              {selectedCount}
            </div>
            <div className="flex items-center justify-between gap-3 text-[1.0625rem]">{applyStatus}</div>
          </fieldset>
        </>
      )}

      {!ready ? (
        <div className={GRID}>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="motion-safe:animate-pulse">
              <div className="aspect-[2/3] rounded-poster bg-fill" />
              <div className="mt-2.5 h-3.5 w-3/4 rounded bg-fill" />
              <div className="mt-1.5 h-2.5 w-1/2 rounded bg-fill" />
            </div>
          ))}
        </div>
      ) : visible.length === 0 ? (
        items.length === 0 ? (
          <EmptyState
            title={section.emptyTitle}
            action={
              <button type="button" onClick={() => setAddOpen(true)} className="btn btn-prominent">
                <PlusIcon aria-hidden className="h-4 w-4" />
                Add your first {section.singular}
              </button>
            }
          >
            {section.emptyBody}
          </EmptyState>
        ) : (
          <EmptyState
            title="Nothing here"
            action={
              <button
                type="button"
                onClick={() => {
                  window.history.replaceState(null, "", pathname);
                  setChecked(new Set());
                }}
                className="btn"
              >
                Clear filters
              </button>
            }
          >
            {q ? `Nothing matches “${query.trim()}”.` : "No titles with this status yet."}
          </EmptyState>
        )
      ) : view === "list" ? (
        <ul className="list-group mt-3 lg:mt-4">
          {visible.map((item) => {
            const detail = [
              item.live_service && item.status === "in_progress"
                ? "Live Service"
                : statusLabel(item.status, section),
              item.progress != null
                ? `${item.progress}${item.meta?.episodes ? ` of ${item.meta.episodes}` : ""} episodes`
                : item.hours_played != null
                  ? `${item.hours_played} h`
                  : null,
              item.release_year,
            ]
              .filter(Boolean)
              .join(" · ");
            return (
              <li
                key={item.id}
                className={`relative before:pointer-events-none before:absolute before:right-0 before:top-0 before:z-10 before:h-px before:origin-top before:scale-y-50 before:bg-separator first:before:hidden ${
                  selecting ? "before:left-[6.625rem]" : "before:left-[4.25rem]"
                }`}
              >
                <SwipeRow
                  disabled={selecting}
                  leading={nextStep(item)}
                  trailing={{
                    label: "Remove",
                    icon: <TrashIcon className="h-5 w-5" />,
                    tone: "danger",
                    onAction: () => removeTitle(item),
                  }}
                >
                  <div className="flex items-stretch">
                    {selecting && (
                      <label className="-mr-4 flex cursor-pointer items-center px-4 has-focus-visible:outline-3 has-focus-visible:-outline-offset-3 has-focus-visible:outline-accent/55">
                        <input
                          type="checkbox"
                          aria-label={`Select ${item.title}`}
                          checked={checked.has(item.id)}
                          disabled={bulkBusy}
                          onChange={() => toggleItem(item.id)}
                          className="sr-only"
                        />
                        <Tick on={checked.has(item.id)} />
                      </label>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        selecting ? toggleItem(item.id) : setSelectedId(item.id)
                      }
                      className="list-row list-row-poster min-w-0 flex-1"
                    >
                      <span className="relative h-15 w-10 shrink-0 overflow-hidden rounded-thumb shadow-poster">
                        <CoverImage src={item.cover_url} title={item.title} sizes="40px" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">{item.title}</span>
                        <span className="block truncate text-footnote tabular-nums text-muted">{detail}</span>
                      </span>
                      {item.rating != null && <StarRating value={item.rating} size={11} />}
                      {!selecting && (
                        <ChevronRightIcon aria-hidden className="-mr-1 h-4 w-4 shrink-0 text-muted/75" />
                      )}
                    </button>
                  </div>
                </SwipeRow>
              </li>
            );
          })}
        </ul>
      ) : (
        <motion.div key="grid" layout className={GRID}>
          <AnimatePresence mode="popLayout" initial={false}>
            {visible.map((item, i) => (
              <div key={item.id} className="relative min-w-0">
                <ItemCard
                  item={item}
                  section={section}
                  index={i}
                  onClick={() =>
                    selecting ? toggleItem(item.id) : setSelectedId(item.id)
                  }
                  onUpdate={selecting ? undefined : update}
                  onRemove={removeTitle}
                />
                {selecting && (
                  <label className="absolute inset-0 z-20 cursor-pointer rounded-poster p-2 has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent/55">
                    <input
                      type="checkbox"
                      checked={checked.has(item.id)}
                      disabled={bulkBusy}
                      onChange={() => toggleItem(item.id)}
                      aria-label={`Select ${item.title}`}
                      className="sr-only"
                    />
                    <Tick on={checked.has(item.id)} onArt />
                  </label>
                )}
              </div>
            ))}
          </AnimatePresence>
        </motion.div>
      )}
      {!desktop && ready && visible.length > 0 && (
        <p className="mt-6 text-center text-footnote tabular-nums text-muted">{totals}</p>
      )}

      <AddModal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        section={section}
        existingIds={new Set(items.map((i) => i.external_id))}
        onAdd={add}
      />
      {IMPORTABLE_MEDIA_TYPES.has(section.mediaType) && (
        <ImportModal
          open={importOpen}
          onClose={() => setImportOpen(false)}
          section={section}
          existingIds={new Set(items.map((i) => i.external_id))}
          existingTitles={items.map((i) => i.title)}
          bulkAdd={bulkAdd}
        />
      )}
      <DetailModal
        item={selected}
        section={section}
        onClose={closeDetail}
        onUpdate={update}
        onRemove={removeById}
        onRefresh={applyDetails}
      />
    </div>
  );
}
