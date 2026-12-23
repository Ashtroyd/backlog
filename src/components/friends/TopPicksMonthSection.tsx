"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { SECTION_BY_MEDIA } from "@/lib/sections";
import { currentMonth, fetchTopPicks, monthLabel, shiftMonth, type TopPick } from "@/lib/top-picks";
import type { BacklogItem, Profile } from "@/lib/types";
import { ChevronLeftIcon, ChevronRightIcon } from "@/components/icons";
import { FriendItemModal } from "./FriendItemModal";
import { PosterTile, TileShapes } from "./parts";

const SHELF = "shelf [--shelf-w:8.25rem] lg:[--shelf-w:9.125rem]";
const STEP =
  "flex h-11 w-11 cursor-pointer items-center justify-center rounded-full text-accent-icon active:opacity-50 disabled:cursor-default disabled:opacity-30 lg:h-8 lg:w-8";

type FriendContext = { profile: Profile; myItemsByKey: Map<string, BacklogItem> };

/** A user's curated top picks, browsable month by month. Pass `friend` when
    viewing someone else's — cards then open a read-only modal instead of
    navigating to your own section page. */
export function TopPicksMonthSection({
  userId,
  friend,
}: {
  userId: string;
  friend?: FriendContext;
}) {
  const [month, setMonth] = useState(currentMonth());
  // Tagged with the user and month they belong to; while another month
  // loads, picks reads as null (the loading state).
  const [loaded, setLoaded] = useState<{ key: string; picks: TopPick[] } | null>(null);
  const picks = loaded?.key === `${userId}:${month}` ? loaded.picks : null;
  const [openId, setOpenId] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetchTopPicks(userId, month)
      .then((p) => alive && setLoaded({ key: `${userId}:${month}`, picks: p }))
      .catch(() => alive && setLoaded({ key: `${userId}:${month}`, picks: [] }));
    return () => {
      alive = false;
    };
  }, [userId, month]);

  const selected = picks?.find((p) => p.item.id === openId)?.item ?? null;
  const mineForSelected =
    friend && selected
      ? friend.myItemsByKey.get(`${selected.media_type}:${selected.external_id}`) ?? null
      : null;

  return (
    <section>
      <div className="mb-1 lg:mb-3 lg:flex lg:items-center lg:justify-between">
        <h2 className="type-heading text-ink">Top picks</h2>
        <div className="flex items-center">
          <span aria-live="polite" className="type-body mr-auto font-semibold text-ink lg:mr-2">
            {monthLabel(month)}
          </span>
          <button
            type="button"
            onClick={() => setMonth((m) => shiftMonth(m, -1))}
            aria-label="Previous month"
            className={STEP}
          >
            <ChevronLeftIcon aria-hidden className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => setMonth((m) => shiftMonth(m, 1))}
            disabled={month >= currentMonth()}
            aria-label="Next month"
            className={`${STEP} -mr-3 lg:-mr-1.5`}
          >
            <ChevronRightIcon aria-hidden className="h-5 w-5" />
          </button>
        </div>
      </div>

      {picks == null ? (
        <TileShapes count={3} className={SHELF} />
      ) : picks.length === 0 ? (
        <p className="type-secondary">No picks chosen for {monthLabel(month)}.</p>
      ) : (
        <div className={SHELF}>
          {picks.map((p) => (
            <TopPickCard
              key={p.id}
              item={p.item}
              onClick={friend ? () => setOpenId(p.item.id) : undefined}
            />
          ))}
        </div>
      )}

      {friend && (
        <FriendItemModal
          item={selected}
          profile={friend.profile}
          mine={mineForSelected}
          onClose={() => setOpenId(null)}
        />
      )}
    </section>
  );
}

function TopPickCard({ item, onClick }: { item: BacklogItem; onClick?: () => void }) {
  const section = SECTION_BY_MEDIA[item.media_type];
  const content = (
    <PosterTile title={item.title} coverUrl={item.cover_url} sizes="150px">
      <span className="block truncate">{section.label}</span>
    </PosterTile>
  );
  return onClick ? (
    <button type="button" onClick={onClick} className="block w-full cursor-pointer rounded-poster text-left active:opacity-80">
      {content}
    </button>
  ) : (
    <Link href={`/${section.slug}`} className="block rounded-poster text-left active:opacity-80">
      {content}
    </Link>
  );
}
