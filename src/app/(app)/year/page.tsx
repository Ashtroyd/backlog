"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/lib/backlog-store";
import { supabase } from "@/lib/supabase";
import { loadYear } from "@/lib/year-data";
import { buildYearStory, storyYears, UNLOCK_AT, type StoryItem, type YearStory } from "@/lib/year-story";
import type { Goal } from "@/lib/goals";
import { CoverImage } from "@/components/CoverImage";
import { GoalBars } from "@/components/Goals";
import { PlaytimeSection } from "@/components/Playtime";
import { StarIcon } from "@/components/icons";
import { PullDown } from "@/components/ui/Controls";
import { Notice, ProgressBar } from "@/components/ui/Feedback";
import { ListRow, SectionHeading } from "@/components/ui/List";
import { PageHeader } from "@/components/ui/PageHeader";
import { buildPlaytime, type Playtime } from "@/lib/playtime";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const TYPE_LABEL = { game: "Games", movie: "Films", series: "Series", anime: "Anime" } as const;
const TYPE_ONE = { game: "Game", movie: "Film", series: "Series", anime: "Anime" } as const;

const fmt = (n: number) => n.toLocaleString("en-GB", { maximumFractionDigits: 1 });
const shortDate = (iso: string) =>
  new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });

function Tile({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="border-line p-4 even:border-l-[0.5px] lg:border-l-[0.5px] lg:first:border-l-0 max-lg:[&:nth-child(n+3)]:border-t-[0.5px]">
      <dt className="type-footnote">{label}</dt>
      <dd className="type-stat text-ink">{value}</dd>
      {detail && <dd className="type-footnote text-pretty">{detail}</dd>}
    </div>
  );
}

/**
 * Finishes per month as columns. One series, so no legend: the busiest months
 * carry their number, the rest show on hover or focus, and a table holds
 * every value for screen readers. An overall goal adds its monthly pace as a
 * dashed reference line.
 */
function MonthChart({ story, monthlyPace }: { story: YearStory; monthlyPace: number | null }) {
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(1, ...story.byMonth, monthlyPace ?? 0);
  const busiest = story.busiestMonth != null ? story.byMonth[story.busiestMonth] : 0;
  const height = 120;
  const y = (v: number) => (v / max) * height;

  return (
    <figure aria-labelledby="month-by-month" className="rounded-group bg-group p-4">
      <div className="relative pt-5" aria-hidden>
        <div className="relative flex items-end justify-between gap-0.5" style={{ height }}>
          {monthlyPace != null && monthlyPace > 0 && (
            <div className="pointer-events-none absolute inset-x-0 z-10" style={{ bottom: y(monthlyPace) }}>
              <div className="border-t border-dashed border-muted" />
              <span className="absolute -top-[1.125rem] left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-group px-1 text-caption2 font-medium text-muted">
                Goal pace {fmt(monthlyPace)}/mo
              </span>
            </div>
          )}
          {story.byMonth.map((count, m) => (
            <div
              key={m}
              tabIndex={0}
              onMouseEnter={() => setActive(m)}
              onMouseLeave={() => setActive((a) => (a === m ? null : a))}
              onFocus={() => setActive(m)}
              onBlur={() => setActive((a) => (a === m ? null : a))}
              onClick={() => setActive(m)}
              className="group relative flex h-full flex-1 cursor-default items-end justify-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
            >
              {count > 0 && (
                <div
                  className={`w-full max-w-4 rounded-t-[4px] transition-opacity forced-colors:bg-[CanvasText] ${active != null && active !== m ? "opacity-50" : ""} ${m === story.busiestMonth ? "bg-bar-strong" : "bg-bar"}`}
                  style={{ height: Math.max(2, y(count)) }}
                />
              )}
              {busiest > 0 && count === busiest && active == null && (
                <span className="absolute text-footnote font-semibold tabular-nums text-ink" style={{ bottom: y(count) + 4 }}>
                  {count}
                </span>
              )}
              {active === m && (
                <span
                  className={`absolute z-20 whitespace-nowrap rounded-seg bg-ink px-2.5 py-1.5 text-footnote text-page ${m > 8 ? "right-0" : m < 3 ? "left-0" : ""}`}
                  style={{ bottom: y(count) + 8 }}
                >
                  <span className="font-semibold">{MONTHS[m]}</span> · {count} finished
                </span>
              )}
            </div>
          ))}
        </div>
        <div className="border-t border-line-strong" />
        <div className="mt-1.5 flex justify-between gap-0.5 text-center text-caption2 text-muted">
          {MONTHS.map((name, m) => (
            <span key={name} className={`flex-1 ${m === story.busiestMonth ? "font-semibold text-ink" : ""}`}>{name[0]}</span>
          ))}
        </div>
      </div>

      <table className="sr-only">
        <caption>Titles finished each month of {story.year}</caption>
        <thead><tr><th scope="col">Month</th><th scope="col">Finished</th></tr></thead>
        <tbody>
          {story.byMonth.map((count, m) => (
            <tr key={m}><th scope="row">{MONTHS[m]}</th><td>{count}</td></tr>
          ))}
        </tbody>
      </table>
      {story.busiestMonth != null && (
        <p className="type-secondary mt-4">
          {MONTHS[story.busiestMonth]} was your busiest month, with {story.byMonth[story.busiestMonth]}{" "}
          {story.byMonth[story.busiestMonth] === 1 ? "finish" : "finishes"}.
        </p>
      )}
    </figure>
  );
}

function CoverRow({ items }: { items: StoryItem[] }) {
  return (
    <ol tabIndex={0} aria-label="Your highest rated" className="shelf [--shelf-w:8.25rem] lg:mx-0 lg:grid-flow-row lg:grid-cols-5 lg:px-0">
      {items.map((item, i) => (
        <li key={item.id}>
          <div className="relative aspect-[2/3] overflow-hidden rounded-poster bg-fill shadow-poster">
            <CoverImage src={item.cover_url} title={item.title} sizes="(min-width: 1024px) 200px, 132px" />
          </div>
          <p className="mt-2 flex gap-1.5 text-subhead font-semibold leading-5 text-ink">
            <span className="font-normal tabular-nums text-muted">{i + 1}</span>
            <span className="truncate">{item.title}</span>
          </p>
          <p className="type-footnote mt-0.5 flex items-center gap-1">
            <StarIcon className="h-3 w-3" aria-hidden /> {item.rating}/5 · {TYPE_ONE[item.media_type]}
          </p>
        </li>
      ))}
    </ol>
  );
}

function Bookend({ label, item }: { label: string; item: StoryItem }) {
  return (
    <ListRow
      poster={<CoverImage src={item.cover_url} title={item.title} sizes="40px" />}
      title={<><span className="type-footnote block font-normal">{label}</span>{item.title}</>}
      detail={`${TYPE_ONE[item.media_type]} · ${shortDate(item.completed_at!)}`}
    />
  );
}

const HOURS_FROM = {
  logged: "From diary sessions",
  finished: "On games you finished",
  both: "Diary sessions and games you finished",
} as const;

function Story({ story, goals, playtime }: { story: YearStory; goals: Goal[]; playtime: Playtime }) {
  const overall = goals.find((g) => g.scope === "all");
  const typeEntries = (Object.keys(TYPE_LABEL) as (keyof typeof TYPE_LABEL)[]).filter((t) => story.byType[t] > 0);

  const hasPlay = playtime.games.length > 0 || playtime.steamOnly.length > 0;
  const hasMilestones = Boolean(story.first || story.last || story.busiestDay);
  const gap = "mt-7 lg:mt-9";

  return (
    <div>
      <section aria-label="The year in numbers">
        <h2 className="text-ink">
          <span className="type-hero mr-1">{story.finished.length}</span>{" "}
          <span className="text-[1.375rem] font-bold leading-7">{story.finished.length === 1 ? "title" : "titles"} finished.</span>
        </h2>
        <p className="type-secondary mt-1">
          {story.averageRating != null ? `You rated them ${story.averageRating.toFixed(1)}/5 on average.` : "None of them rated yet."}
        </p>
        <dl className="mt-4 grid grid-cols-2 overflow-hidden rounded-group bg-group lg:mt-5 lg:grid-cols-4">
          <Tile label="Finished" value={fmt(story.finished.length)} detail={typeEntries.map((t) => `${story.byType[t]}\u00a0${TYPE_LABEL[t].toLowerCase()}`).join(" · ") || undefined} />
          <Tile
            label="Hours played"
            value={story.hoursPlayed != null ? fmt(story.hoursPlayed) : "–"}
            detail={story.hoursFrom ? HOURS_FROM[story.hoursFrom] : "Log game sessions to count them"}
          />
          <Tile label="Episodes" value={fmt(story.episodesWatched)} detail="From your watch history" />
          <Tile label="Active days" value={fmt(story.activeDays)} detail="Days with something logged" />
        </dl>
      </section>

      {story.topRated.length > 0 && (
        <section className={gap}>
          <SectionHeading>Your highest rated</SectionHeading>
          <CoverRow items={story.topRated} />
        </section>
      )}

      {/* Two columns that pack upwards when a section has nothing to show. */}
      <div className={`${gap} grid items-start gap-x-5 gap-y-7 lg:grid-flow-row-dense lg:grid-cols-2 lg:gap-y-9`}>
        <section className={`min-w-0 ${goals.length > 0 ? "lg:col-start-1" : "lg:col-span-2"}`}>
          <SectionHeading id="month-by-month" trailing={<span className="type-secondary">Titles finished</span>}>Month by month</SectionHeading>
          <MonthChart story={story} monthlyPace={overall ? overall.target / 12 : null} />
        </section>

        {goals.length > 0 && (
          <section className="min-w-0 lg:col-start-2">
            <SectionHeading>Goals</SectionHeading>
            <GoalBars goals={goals} items={story.finished} />
          </section>
        )}

        {hasPlay && (
          <div className="min-w-0 lg:col-start-1">
            <PlaytimeSection playtime={playtime} period={String(story.year)} />
          </div>
        )}

        {hasMilestones && (
          <section className="min-w-0 lg:col-start-2 lg:row-span-2">
            <SectionHeading>Milestones</SectionHeading>
            <div className="list-group">
              {story.first && <Bookend label="First finish" item={story.first} />}
              {story.last && <Bookend label="Latest finish" item={story.last} />}
              {story.busiestDay && (
                <ListRow
                  className="py-3"
                  title={<><span className="type-footnote block">Busiest day</span><span className="font-semibold">{shortDate(story.busiestDay.date)}</span></>}
                  trailing={<span className="type-secondary">{story.busiestDay.count} things logged</span>}
                />
              )}
            </div>
          </section>
        )}

        {story.topGenres.length > 0 && (
          <section className="min-w-0 lg:col-start-1">
            <SectionHeading>Top genres</SectionHeading>
            <ol className="list-group">
              {story.topGenres.map((g) => (
                <li key={g.genre}>
                  <ListRow title={g.genre} trailing={<span className="tabular-nums text-muted">{g.count}</span>} />
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>

      <p className="type-footnote mt-6 px-4 lg:mt-8">
        Finishes are grouped by completion date in UTC, like the monthly recap. Hours come from game sessions in your
        diary, including those synced from Steam. A game you finished counts its full hours when that&rsquo;s more, which
        can include play from earlier years. Episodes come from your watch history. Ratings reflect your library today.
      </p>
    </div>
  );
}

function Teaser({ story, current }: { story: YearStory; current: boolean }) {
  const left = UNLOCK_AT - story.activity;
  return (
    <section>
      <h2 className="type-heading text-balance text-ink">
        {current ? "Your year is just getting started." : `Not much logged in ${story.year}.`}
      </h2>
      <p className="type-secondary mt-1.5 max-w-xl text-pretty">
        {current
          ? `Log ${left} more ${left === 1 ? "thing" : "things"} (finishes, diary entries or episodes) and your Year in Backlog fills in here.`
          : `The full story needs at least ${UNLOCK_AT} things logged. This year has ${story.activity}.`}
      </p>
      <div className="mt-5 max-w-xl">
        <ProgressBar value={story.activity} max={UNLOCK_AT} label="Year in Backlog unlock" size={6} />
        <p className="type-footnote mt-2 tabular-nums">{story.activity} of {UNLOCK_AT}</p>
      </div>
      {current && (
        <div className="mt-5 flex flex-wrap gap-2">
          <Link href="/diary" className="btn btn-prominent">Open your diary</Link>
          <Link href="/library" className="btn">Go to library</Link>
        </div>
      )}
    </section>
  );
}

function Loading() {
  return (
    <div role="status">
      <span className="sr-only">Loading your year…</span>
      <div aria-hidden className="motion-safe:animate-pulse">
        <div className="h-[4.25rem] w-60 rounded-group bg-fill lg:h-19" />
        <div className="mt-2 h-4 w-44 rounded bg-fill" />
        <div className="mt-5 h-56 rounded-group bg-fill lg:h-[6.5rem]" />
        <div className="mt-8 h-6 w-48 rounded bg-fill lg:mt-10" />
        <div className="shelf mt-3 overflow-hidden [--shelf-w:8.25rem] lg:mx-0 lg:grid-flow-row lg:grid-cols-5 lg:px-0">
          {[0, 1, 2, 3, 4].map((n) => <div key={n} className="aspect-[2/3] rounded-poster bg-fill" />)}
        </div>
      </div>
    </div>
  );
}

type Loaded = Awaited<ReturnType<typeof loadYear>>;

function YearContent({ userId, year, onYears }: { userId: string; year: number; onYears: (years: number[]) => void }) {
  const [state, setState] = useState<{ data: Loaded | null; error: boolean }>({ data: null, error: false });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    loadYear(supabase, userId, year)
      .then((data) => { if (alive) { setState({ data, error: false }); onYears(storyYears(data.items)); } })
      .catch(() => { if (alive) setState({ data: null, error: true }); });
    return () => { alive = false; };
  }, [userId, year, attempt, onYears]);

  const story = useMemo(
    () => (state.data ? buildYearStory(year, state.data.items, state.data.entries, state.data.sessions) : null),
    [state.data, year],
  );

  const playtime = useMemo(
    () => (state.data ? buildPlaytime(String(year), state.data.entries, state.data.items, state.data.steam) : null),
    [state.data, year],
  );

  if (state.error) {
    return (
      <Notice
        kind="error"
        action={
          <button type="button" onClick={() => { setState({ data: null, error: false }); setAttempt((n) => n + 1); }} className="btn">
            Retry
          </button>
        }
      >
        Your year couldn&rsquo;t load. Check your connection and try again.
      </Notice>
    );
  }
  if (!story || !playtime || !state.data) return <Loading />;
  if (story.activity < UNLOCK_AT) {
    return (
      <div className="space-y-8">
        <Teaser story={story} current={year === new Date().getUTCFullYear()} />
        <PlaytimeSection playtime={playtime} period={String(year)} />
      </div>
    );
  }
  return <Story story={story} goals={state.data.goals} playtime={playtime} />;
}

export default function YearPage() {
  const { session } = useAuth();
  const thisYear = new Date().getUTCFullYear();
  const [year, setYear] = useState(thisYear);
  const [years, setYears] = useState<number[]>([thisYear]);

  return (
    <div className="space-y-5 pb-8">
      <PageHeader
        title={`Your ${year} in Backlog`}
        subtitle={year === thisYear ? "The year so far: what you finished, and what stood out." : "What you finished, and what stood out."}
        back={{ label: "Back to Up Next", href: "/" }}
        actions={years.length > 1 && (
          <PullDown aria-label="Year" value={year} onChange={(e) => setYear(Number(e.target.value))}>
            {years.map((y) => <option key={y} value={y}>{y}</option>)}
          </PullDown>
        )}
      />
      {session && <YearContent key={session.user.id + year} userId={session.user.id} year={year} onYears={setYears} />}
    </div>
  );
}
