"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence } from "motion/react";
import { useAuth } from "@/lib/backlog-store";
import { fetchSharedBacklog, type SharedEntry, type SharedStatus } from "@/lib/shared-backlog";
import { SECTIONS, SECTION_SLUGS, type SectionSlug } from "@/lib/sections";
import { PlusIcon } from "@/components/icons";
import { AddSharedModal } from "./AddSharedModal";
import { SharedItemCard } from "./SharedItemCard";
import { SharedItemDetailModal } from "./SharedItemDetailModal";
import { TITLE_DROPS } from "../page-title";
import { FriendsTabs } from "../FriendsTabs";
import { Segmented, WordFilter } from "../ui/Controls";
import { EmptyState } from "../ui/Feedback";
import { useIsDesktop } from "../ui/PageHeader";
import { TILE_GRID, TileShapes } from "../friends/parts";

type MediaFilter = "all" | SectionSlug;
type StatusFilter = "all" | SharedStatus;
const STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "planned", label: "Planned" },
  { value: "completed", label: "Done together" },
];

export default function SharedBacklogPage() {
  const { session } = useAuth();
  const myId = session?.user?.id ?? null;

  const [entries, setEntries] = useState<SharedEntry[] | null>(null);
  const [mediaFilter, setMediaFilter] = useState<MediaFilter>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const desktop = useIsDesktop();
  const [addOpen, setAddOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!myId) return;
    fetchSharedBacklog(myId)
      .then(setEntries)
      .catch(() => setEntries([]));
  }, [myId]);

  useEffect(() => {
    load();
  }, [load]);

  const counts = useMemo(() => {
    const c: Record<MediaFilter, number> = {
      all: entries?.length ?? 0,
      games: 0,
      movies: 0,
      series: 0,
      anime: 0,
    };
    for (const e of entries ?? []) {
      for (const slug of SECTION_SLUGS) {
        if (SECTIONS[slug].mediaType === e.item.media_type) c[slug]++;
      }
    }
    return c;
  }, [entries]);

  const visible = useMemo(() => {
    if (!entries) return [];
    return entries.filter((e) => {
      if (mediaFilter !== "all" && SECTIONS[mediaFilter].mediaType !== e.item.media_type) {
        return false;
      }
      if (statusFilter !== "all" && e.item.status !== statusFilter) return false;
      return true;
    });
  }, [entries, mediaFilter, statusFilter]);

  const selected = entries?.find((e) => e.item.id === selectedId) ?? null;

  return (
    <div className={TITLE_DROPS}>
      <FriendsTabs
        active="shared"
        actions={
          desktop ? (
            <button
              type="button"
              onClick={() => setAddOpen(true)}
              // The empty page has the filled button instead: one per screen.
              className={`btn ${entries?.length === 0 ? "" : "btn-prominent"}`}
            >
              <PlusIcon aria-hidden className="h-4 w-4" />
              Add to shared backlog
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setAddOpen(true)}
              aria-label="Add to shared backlog"
              title="Add to shared backlog"
              className="btn-round text-accent-icon"
            >
              <PlusIcon aria-hidden />
            </button>
          )
        }
      />
      <div className="mt-5 lg:mt-4">
        <h2 className="type-heading text-ink">Shared Backlog</h2>
        <p className="type-footnote mt-0.5 min-h-[1.125rem]">
          {entries === null
            ? " "
            : entries.length === 0
              ? "Nothing here yet"
              : `${entries.length} title${entries.length === 1 ? "" : "s"} planned with friends`}
        </p>
      </div>

      <div className="mt-2 lg:mt-4 lg:flex lg:flex-wrap lg:items-center lg:gap-x-6 lg:gap-y-3">
        <WordFilter
          label="Type"
          options={(["all", ...SECTION_SLUGS] as MediaFilter[]).map((f) => ({
            value: f,
            label: f === "all" ? "All" : SECTIONS[f].label,
            count: counts[f],
          }))}
          value={mediaFilter}
          onChange={setMediaFilter}
          className="lg:min-w-0 lg:flex-[1_1_20rem]"
        />
        <Segmented
          label="Status"
          role="pressed"
          options={STATUS_OPTIONS}
          value={statusFilter}
          onChange={setStatusFilter}
          className="mt-2 max-[359px]:[&_.seg-item]:px-0 sm:max-w-md lg:mt-0 lg:w-84 lg:max-w-full"
        />
      </div>

      <div className="relative mt-5">
        {entries === null ? (
          <TileShapes count={6} />
        ) : visible.length === 0 ? (
          <EmptyState
            title={entries.length === 0 ? "Nothing planned yet" : "Nothing here"}
            action={
              entries.length === 0 && (
                <button type="button" onClick={() => setAddOpen(true)} className="btn btn-prominent">
                  <PlusIcon aria-hidden className="h-4 w-4" />
                  Add your first title
                </button>
              )
            }
          >
            {entries.length === 0
              ? "Pick a title and a friend, and it lands here for both of you to track."
              : "Nothing matches this filter."}
          </EmptyState>
        ) : (
          <div className={TILE_GRID}>
            <AnimatePresence mode="popLayout" initial={false}>
              {visible.map((entry) => (
                <SharedItemCard
                  key={entry.item.id}
                  entry={entry}
                  onClick={() => setSelectedId(entry.item.id)}
                />
              ))}
            </AnimatePresence>
          </div>
        )}
      </div>

      <AddSharedModal open={addOpen} onClose={() => setAddOpen(false)} onAdded={load} />
      <SharedItemDetailModal
        entry={selected}
        onClose={() => setSelectedId(null)}
        onChanged={load}
      />
    </div>
  );
}
