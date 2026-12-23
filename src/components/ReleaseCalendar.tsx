"use client";

import { useMemo, useState } from "react";
import { useAuth } from "@/lib/backlog-store";
import { openCommandPalette } from "@/lib/command-palette-bus";
import { shiftMonth } from "@/lib/diary";
import {
  addDays,
  buildCalendar,
  dayHeading,
  localDay,
  type CalendarDay,
  type CalendarEvent,
  type VagueEvent,
} from "@/lib/releases";
import { SECTION_BY_MEDIA, SECTION_SLUGS, SECTIONS } from "@/lib/sections";
import type { MediaType } from "@/lib/types";
import { useReleases } from "@/lib/use-releases";
import { CoverImage } from "./CoverImage";
import { DayGroup, MONTH_COLUMNS, MONTH_STICKY, MonthGrid, MonthStepper } from "./MonthGrid";
import { Segmented, WordFilter } from "./ui/Controls";
import { EmptyState, Notice } from "./ui/Feedback";
import { ListRow } from "./ui/List";
import { PageHeader } from "./ui/PageHeader";

type View = "upcoming" | "month";
const VIEWS: { value: View; label: string }[] = [
  { value: "upcoming", label: "Upcoming" },
  { value: "month", label: "Month" },
];
/** Upcoming opens on this many days; a long-running weekly show would fill months of rows. */
const FIRST_DAYS = 45;
const MONTHS_AHEAD = 5;

const itemHref = (item: CalendarEvent["item"]) => `/${SECTION_BY_MEDIA[item.media_type].slug}?item=${item.id}`;

function Badge({ children }: { children: React.ReactNode }) {
  return (
    <span className="flex h-5 items-center rounded-md bg-fill px-1.5 text-caption2 font-semibold text-ink">{children}</span>
  );
}

function Row({
  item,
  detail,
  badges,
  when,
}: {
  item: CalendarEvent["item"];
  detail: string;
  badges?: string[];
  when?: React.ReactNode;
}) {
  return (
    <li>
      <ListRow
        href={itemHref(item)}
        poster={<CoverImage src={item.cover_url} title={item.title} sizes="40px" />}
        title={<span className="line-clamp-2 whitespace-normal">{item.title}</span>}
        detail={
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 tabular-nums">
            {detail}
            {badges?.map((b) => <Badge key={b}>{b}</Badge>)}
          </span>
        }
        trailing={when}
      />
    </li>
  );
}

function EventRow({ event }: { event: CalendarEvent }) {
  const type = SECTION_BY_MEDIA[event.item.media_type].singular;
  const film = event.item.media_type === "movie" || event.item.media_type === "game";
  const badges = [
    // A whole season in one go is both; "Full season" says it better.
    ...(event.premiere && event.finale && !film && event.detail.includes("–")
      ? ["Full season"]
      : [...(event.premiere ? ["Premiere"] : []), ...(event.finale ? ["Finale"] : [])]),
    ...(event.region === "US" ? ["US date"] : []),
  ];
  return (
    <Row
      item={event.item}
      detail={film ? `${type[0].toUpperCase()}${type.slice(1)} release` : event.detail}
      badges={badges}
      when={event.at && (
        <time dateTime={event.at} className="type-secondary tabular-nums text-ink">
          {new Date(event.at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}
        </time>
      )}
    />
  );
}

function DayList({ days, today, trailing }: { days: CalendarDay[]; today: string; trailing?: React.ReactNode }) {
  return days.map((day, i) => (
    <DayGroup key={day.date} id={`release-${day.date}`} heading={dayHeading(day.date, today)} trailing={i === 0 && trailing}>
      {day.events.map((event) => <EventRow key={event.key} event={event} />)}
    </DayGroup>
  ));
}

function VagueList({ events }: { events: VagueEvent[] }) {
  if (!events.length) return null;
  return (
    <DayGroup id="release-vague" heading="No exact date yet">
      {events.map((e) => (
        <Row key={e.key} item={e.item} detail={e.label === "No date yet" ? "Announced" : `Expected ${e.label}`} />
      ))}
    </DayGroup>
  );
}

function Loading() {
  return (
    <div role="status" className="max-w-[41rem] space-y-6">
      <span className="sr-only">Loading your calendar…</span>
      {[2, 1, 2].map((rows, i) => (
        <div key={i} aria-hidden className="motion-safe:animate-pulse">
          <div className="mb-2 h-5 w-28 rounded bg-fill" />
          <div className="list-group">
            {Array.from({ length: rows }, (_, n) => (
              <div key={n} className="list-row list-row-poster">
                <div className="h-15 w-10 rounded-thumb bg-fill" />
                <div className="flex-1 space-y-2"><div className="h-4 w-2/3 rounded bg-fill" /><div className="h-3 w-1/4 rounded bg-fill" /></div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function MonthView({ days, today, vague }: { days: CalendarDay[]; today: string; vague: React.ReactNode }) {
  const thisMonth = today.slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const [selected, setSelected] = useState<string | null>(null);
  const inMonth = days.filter((d) => d.date.startsWith(month));
  const shown = selected ? inMonth.filter((d) => d.date === selected) : inMonth;
  // At least a few months ahead, and as far as the last dated release.
  const ahead = shiftMonth(thisMonth, MONTHS_AHEAD);
  const furthest = days.at(-1)?.date.slice(0, 7) ?? ahead;
  const lastMonth = furthest > ahead ? furthest : ahead;
  const wholeMonth = selected && (
    <button type="button" onClick={() => setSelected(null)} className="btn-plain">Show the whole month</button>
  );
  return (
    <div className={MONTH_COLUMNS}>
      <div className={`space-y-2 ${MONTH_STICKY}`}>
        <MonthStepper month={month} onChange={(m) => { setMonth(m); setSelected(null); }} min={thisMonth} max={lastMonth} />
        <MonthGrid
          month={month}
          days={inMonth.map((d) => ({ date: d.date, count: d.events.length, title: d.events[0].item.title, coverUrl: d.events[0].item.cover_url }))}
          today={today}
          selected={selected}
          onSelect={(d) => setSelected(selected === d ? null : d)}
          label="releases"
          noun={["release", "releases"]}
          dayLabel={(d) => dayHeading(d, today)}
        />
      </div>
      <div className="min-w-0 space-y-6 lg:pt-1.5">
        {shown.length ? (
          <DayList days={shown} today={today} trailing={wholeMonth} />
        ) : (
          <EmptyState title="A quiet month." action={wholeMonth}>Nothing from your library has a date in this month yet.</EmptyState>
        )}
        {vague}
      </div>
    </div>
  );
}

function CalendarContent({ userId }: { userId: string }) {
  const { data, checking, failed, error, retry } = useReleases(userId);
  const [view, setView] = useState<View>("upcoming");
  const [type, setType] = useState<MediaType | null>(null);
  const [showAll, setShowAll] = useState(false);
  const today = localDay(new Date());

  const calendar = useMemo(() => (data ? buildCalendar(data.releases, data.items) : null), [data]);
  const types = useMemo(() => {
    if (!calendar) return [];
    const present = new Set([...calendar.days.flatMap((d) => d.events), ...calendar.vague].map((e) => e.item.media_type));
    return SECTION_SLUGS.map((s) => SECTIONS[s]).filter((s) => present.has(s.mediaType));
  }, [calendar]);
  // A filter whose last title has gone would otherwise hide everything.
  const active = types.some((s) => s.mediaType === type) ? type : null;

  if (error) {
    return (
      <Notice kind="error" action={<button type="button" onClick={retry} className="btn">Retry</button>}>
        Your calendar couldn’t load. Check your connection and try again.
      </Notice>
    );
  }
  if (!calendar || (checking && !calendar.days.length && !calendar.vague.length)) return <Loading />;

  const days = calendar.days
    .map((d) => ({ ...d, events: d.events.filter((e) => !active || e.item.media_type === active) }))
    .filter((d) => d.events.length);
  const vague = calendar.vague.filter((e) => !active || e.item.media_type === active);
  const upcoming = days.filter((d) => d.date >= today);
  const near = upcoming.filter((d) => d.date <= addDays(today, FIRST_DAYS));
  const hasMore = near.length < upcoming.length;

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <div className="space-y-2 lg:flex lg:flex-wrap lg:items-center lg:gap-x-4 lg:gap-y-2 lg:space-y-0">
          <Segmented label="Calendar view" role="pressed" options={VIEWS} value={view} onChange={setView} className="lg:w-60 lg:shrink-0" />
          {types.length > 1 && (
            <WordFilter
              label="Filter by type"
              options={[{ value: "all", label: "All" }, ...types.map((s) => ({ value: s.mediaType, label: s.label }))]}
              value={active ?? "all"}
              onChange={(v) => setType(v === "all" ? null : v)}
              className="lg:min-w-0 lg:flex-[1_1_18rem]"
            />
          )}
        </div>
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 has-[>p:empty]:hidden">
          <p role="status" className="type-footnote empty:hidden">
            {checking
              ? "Checking for new dates…"
              : failed > 0
                ? `Couldn’t check ${failed} ${failed === 1 ? "title" : "titles"} just now, so some dates may be missing.`
                : ""}
          </p>
          {!checking && failed > 0 && (
            <button type="button" onClick={retry} className="btn-plain text-footnote">Try again</button>
          )}
        </div>
      </div>

      {view === "month" ? (
        <div className="@container">
          <MonthView days={days} today={today} vague={<VagueList events={vague} />} />
        </div>
      ) : (
        <div className="max-w-[41rem] space-y-6">
          {!upcoming.length && (
            <EmptyState
              title="Nothing dated yet."
              action={!vague.length && (
                <button type="button" onClick={() => openCommandPalette()} className="btn btn-prominent">
                  Find something to add
                </button>
              )}
            >
              {vague.length
                ? "The titles below are on their way but don’t have an exact day."
                : "Add shows you’re watching, or films and games that aren’t out yet, and their dates appear here."}
            </EmptyState>
          )}
          <DayList days={showAll ? upcoming : near} today={today} />
          {hasMore && !showAll && (
            <div className="flex justify-center">
              <button type="button" onClick={() => setShowAll(true)} className="btn">Show later releases</button>
            </div>
          )}
          <VagueList events={vague} />
        </div>
      )}

      <p className="type-footnote">
        Times are in your time zone. Dates from TVMaze, AniList, Steam and Wikidata.
      </p>
    </div>
  );
}

export function ReleaseCalendar() {
  const { session } = useAuth();
  return (
    <div className="space-y-5 pb-8">
      <PageHeader
        title="Calendar"
        subtitle="New episodes, films and games from your library, day by day."
        back={{ label: "Back to Up Next", href: "/" }}
      />
      {session && <CalendarContent key={session.user.id} userId={session.user.id} />}
    </div>
  );
}
