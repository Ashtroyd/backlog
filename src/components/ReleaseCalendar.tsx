"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useAuth } from "@/lib/backlog-store";
import { openCommandPalette } from "@/lib/command-palette-bus";
import { shiftMonth } from "@/lib/diary";
import { recapLabel } from "@/lib/recap-month";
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
import { ChevronLeftIcon, ChevronRightIcon } from "./icons";
import { MonthGrid } from "./MonthGrid";

type View = "upcoming" | "month";
const VIEWS: { key: View; label: string }[] = [
  { key: "upcoming", label: "Upcoming" },
  { key: "month", label: "Month" },
];
/** Upcoming opens on this many days; a long-running weekly show would fill months of rows. */
const FIRST_DAYS = 45;
const MONTHS_AHEAD = 5;

const itemHref = (item: CalendarEvent["item"]) => `/${SECTION_BY_MEDIA[item.media_type].slug}?item=${item.id}`;

function Badge({ children }: { children: React.ReactNode }) {
  return (
    <span className="rounded-full bg-accent-soft px-2 py-0.5 text-caption2 font-semibold text-ink">{children}</span>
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
      <Link href={itemHref(item)} className="flex min-h-11 items-center gap-3 px-4 py-3 transition-colors hover:bg-ivory/60">
        <div className="relative aspect-[2/3] w-11 shrink-0 overflow-hidden rounded-md bg-ivory">
          <CoverImage src={item.cover_url} title={item.title} sizes="44px" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 text-subhead font-medium leading-snug text-ink">{item.title}</p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-footnote tabular-nums text-muted">
            {detail}
            {badges?.map((b) => <Badge key={b}>{b}</Badge>)}
          </p>
        </div>
        {when}
      </Link>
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
        <time dateTime={event.at} className="shrink-0 text-footnote font-medium tabular-nums text-ink">
          {new Date(event.at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}
        </time>
      )}
    />
  );
}

function DayList({ days, today }: { days: CalendarDay[]; today: string }) {
  return days.map((day) => (
    <section key={day.date} aria-labelledby={`release-${day.date}`}>
      <h2 id={`release-${day.date}`} className="mb-2 text-subhead font-semibold text-ink">
        {dayHeading(day.date, today)}
      </h2>
      <ul className="divide-y divide-line overflow-hidden rounded-xl bg-surface">
        {day.events.map((event) => <EventRow key={event.key} event={event} />)}
      </ul>
    </section>
  ));
}

function VagueList({ events }: { events: VagueEvent[] }) {
  if (!events.length) return null;
  return (
    <section aria-labelledby="release-vague">
      <h2 id="release-vague" className="mb-2 text-subhead font-semibold text-ink">No exact date yet</h2>
      <ul className="divide-y divide-line overflow-hidden rounded-xl bg-surface">
        {events.map((e) => (
          <Row key={e.key} item={e.item} detail={e.label === "No date yet" ? "Announced" : `Expected ${e.label}`} />
        ))}
      </ul>
    </section>
  );
}

function Empty({ title, body, children }: { title: string; body: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-2xl bg-surface p-6">
      <p className="font-display text-lg font-bold text-ink">{title}</p>
      <p className="mt-1 text-subhead text-muted">{body}</p>
      {children}
    </div>
  );
}

function Loading() {
  return (
    <div role="status" className="space-y-5">
      <span className="sr-only">Loading your calendar…</span>
      {[2, 1, 2].map((rows, i) => (
        <div key={i} aria-hidden className="motion-safe:animate-pulse">
          <div className="mb-2 h-5 w-28 rounded bg-ivory" />
          <div className="divide-y divide-line overflow-hidden rounded-xl bg-surface">
            {Array.from({ length: rows }, (_, n) => (
              <div key={n} className="flex items-center gap-3 px-4 py-3">
                <div className="aspect-[2/3] w-11 rounded-md bg-ivory" />
                <div className="flex-1 space-y-2"><div className="h-4 w-2/3 rounded bg-ivory" /><div className="h-3 w-1/4 rounded bg-ivory" /></div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function MonthView({ days, today }: { days: CalendarDay[]; today: string }) {
  const thisMonth = today.slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const [selected, setSelected] = useState<string | null>(null);
  const inMonth = days.filter((d) => d.date.startsWith(month));
  const shown = selected ? inMonth.filter((d) => d.date === selected) : inMonth;
  // At least a few months ahead, and as far as the last dated release.
  const ahead = shiftMonth(thisMonth, MONTHS_AHEAD);
  const furthest = days.at(-1)?.date.slice(0, 7) ?? ahead;
  const lastMonth = furthest > ahead ? furthest : ahead;
  const go = (by: number) => { setMonth((m) => shiftMonth(m, by)); setSelected(null); };
  const arrow = "flex h-11 w-11 items-center justify-center rounded-full text-accent hover:bg-ivory disabled:opacity-30";
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2">
        <button type="button" onClick={() => go(-1)} disabled={month <= thisMonth} aria-label="Previous month" className={arrow}>
          <ChevronLeftIcon className="h-5 w-5" />
        </button>
        <p className="min-w-40 text-center font-display text-xl font-bold text-ink" aria-live="polite">{recapLabel(month)}</p>
        <button type="button" onClick={() => go(1)} disabled={month >= lastMonth} aria-label="Next month" className={arrow}>
          <ChevronRightIcon className="h-5 w-5" />
        </button>
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,420px)_1fr]">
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
        <div className="min-w-0 space-y-5">
          {selected && (
            <button type="button" onClick={() => setSelected(null)} className="min-h-11 text-subhead font-medium text-accent">
              Show the whole month
            </button>
          )}
          {shown.length ? <DayList days={shown} today={today} /> : <Empty title="A quiet month." body="Nothing from your library has a date in this month yet." />}
        </div>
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
      <div role="status" className="rounded-2xl bg-surface p-6">
        <p className="text-subhead text-body">Your calendar couldn’t load. Check your connection and try again.</p>
        <button type="button" onClick={retry} className="mt-4 min-h-11 rounded-full bg-accent-fill px-5 text-subhead font-semibold text-white hover:bg-accent-fill-hover">Retry</button>
      </div>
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
      <div className="flex flex-wrap items-center gap-3">
        <div role="group" aria-label="Calendar view" className="flex w-full rounded-[10px] bg-ivory p-0.5 sm:w-64">
          {VIEWS.map((v) => (
            <button
              key={v.key}
              type="button"
              aria-pressed={view === v.key}
              onClick={() => setView(v.key)}
              className={`min-h-11 flex-1 rounded-lg px-2 text-footnote font-medium transition-colors sm:min-h-9 ${
                view === v.key ? "bg-surface font-semibold text-ink shadow-sm" : "text-muted hover:text-ink"
              }`}
            >
              {v.label}
            </button>
          ))}
        </div>
        {types.length > 1 && (
          <div role="group" aria-label="Filter by type" className="flex flex-wrap gap-2">
            {[{ mediaType: null, label: "All" }, ...types].map((s) => (
              <button
                key={s.label}
                type="button"
                aria-pressed={active === s.mediaType}
                onClick={() => setType(s.mediaType)}
                className={`min-h-11 rounded-full px-4 text-footnote font-medium transition-colors sm:min-h-9 ${
                  active === s.mediaType ? "bg-ink text-paper" : "bg-ivory text-ink hover:bg-line"
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
        )}
      </div>

      <p role="status" className="text-footnote text-muted empty:hidden">
        {checking
          ? "Checking for new dates…"
          : failed > 0
            ? `Couldn’t check ${failed} ${failed === 1 ? "title" : "titles"} just now, so some dates may be missing.`
            : ""}
      </p>
      {!checking && failed > 0 && (
        <button type="button" onClick={retry} className="-mt-4 min-h-11 text-subhead font-medium text-accent">Try again</button>
      )}

      {view === "month" ? (
        <>
          <MonthView days={days} today={today} />
          <VagueList events={vague} />
        </>
      ) : (
        <div className="max-w-2xl space-y-6">
          {!upcoming.length && (
            <Empty
              title="Nothing dated yet."
              body={vague.length
                ? "The titles below are on their way but don’t have an exact day."
                : "Add shows you’re watching, or films and games that aren’t out yet, and their dates appear here."}
            >
              {!vague.length && (
                <button type="button" onClick={() => openCommandPalette()} className="mt-4 min-h-11 rounded-full bg-accent-fill px-5 text-subhead font-semibold text-white hover:bg-accent-fill-hover">
                  Find something to add
                </button>
              )}
            </Empty>
          )}
          <DayList days={showAll ? upcoming : near} today={today} />
          {hasMore && !showAll && (
            <button type="button" onClick={() => setShowAll(true)} className="min-h-11 rounded-full bg-ivory px-5 text-subhead font-medium text-ink hover:bg-line">
              Show later releases
            </button>
          )}
          <VagueList events={vague} />
        </div>
      )}

      <p className="text-footnote text-muted">
        Times are in your time zone. Dates from TVMaze, AniList, Steam and Wikidata.
      </p>
    </div>
  );
}

export function ReleaseCalendar() {
  const { session } = useAuth();
  return (
    <div className="space-y-6 pb-8 pt-10 sm:pt-12">
      <header>
        <h1 className="font-display text-4xl font-bold tracking-tight text-ink">Calendar</h1>
        <p className="mt-1 text-subhead text-muted">New episodes, films and games from your library, day by day.</p>
      </header>
      {session && <CalendarContent key={session.user.id} userId={session.user.id} />}
    </div>
  );
}
