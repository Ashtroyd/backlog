"use client";

import { useMemo, useState } from "react";
import { AnimatePresence } from "motion/react";
import {
  SECTIONS,
  SECTION_BY_MEDIA,
  SECTION_SLUGS,
  type SectionSlug,
} from "@/lib/sections";
import type { BacklogItem, Profile } from "@/lib/types";
import { ItemCard } from "@/components/ItemCard";
import { WordFilter } from "@/components/ui/Controls";
import { SectionHeading } from "@/components/ui/List";
import { FriendItemModal } from "./FriendItemModal";
import { TILE_GRID } from "./parts";

/** Read-only browse of a friend's library, grouped by section. */
export function FriendLibrary({
  items,
  profile,
  myItemsByKey,
}: {
  items: BacklogItem[];
  profile: Profile;
  myItemsByKey: Map<string, BacklogItem>;
}) {
  // Only show sections the friend actually has entries in.
  const counts = useMemo(() => {
    const c = {} as Record<SectionSlug, number>;
    SECTION_SLUGS.forEach((s) => (c[s] = 0));
    for (const it of items) c[SECTION_BY_MEDIA[it.media_type].slug]++;
    return c;
  }, [items]);

  const available = SECTION_SLUGS.filter((s) => counts[s] > 0);
  const [chosen, setActive] = useState<SectionSlug | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  // items arrives as [] on the first render (the parent fetches it async),
  // so derive the tab rather than fixing it in state: whatever was tapped
  // while it has anything, otherwise the first section that does.
  const active: SectionSlug =
    chosen && available.includes(chosen) ? chosen : (available[0] ?? "games");

  const visible = items.filter(
    (i) => SECTIONS[active].mediaType === i.media_type,
  );
  const selected = items.find((i) => i.id === openId) ?? null;
  const mineForSelected = selected
    ? myItemsByKey.get(`${selected.media_type}:${selected.external_id}`) ?? null
    : null;

  if (items.length === 0) {
    return (
      <p className="type-secondary">
        {profile.display_name} hasn&apos;t added anything visible to you yet.
      </p>
    );
  }

  return (
    <section>
      <SectionHeading>Library</SectionHeading>
      <WordFilter
        label={`${profile.display_name}'s library`}
        options={available.map((s) => ({ value: s, label: SECTIONS[s].label, count: counts[s] }))}
        value={active}
        onChange={setActive}
      />

      <div className={`relative mt-3 ${TILE_GRID}`}>
        <AnimatePresence mode="popLayout" initial={false}>
          {visible.map((item, i) => (
            <ItemCard
              key={item.id}
              item={item}
              section={SECTIONS[active]}
              index={i}
              onClick={() => setOpenId(item.id)}
            />
          ))}
        </AnimatePresence>
      </div>

      <FriendItemModal
        item={selected}
        profile={profile}
        mine={mineForSelected}
        onClose={() => setOpenId(null)}
      />
    </section>
  );
}
