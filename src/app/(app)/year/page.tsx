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
import { buildPlaytime, type Playtime } from "@/lib/playtime";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const TYPE_LABEL = { game: "Games", movie: "Films", series: "Series", anime: "Anime" } as const;
const TYPE_ONE = { game: "Game", movie: "Film", series: "Series", anime: "Anime" } as const;

const fmt = (n: number) => n.toLocaleString("en-GB", { maximumFractionDigits: 1 });
const shortDate = (iso: string) =>
  new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });

function Tile({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="rounded-2xl bg-surface p-4">
      <dt className="text-footnote text-muted">{label}</dt>
      <dd className="mt-1 font-display text-3xl font-bold tabular-nums text-ink">{value}</dd>
      {detail && <dd className="mt-0.5 text-footnote text-muted">{detail}</dd>}
    </div>
  );
}

/**
 * Finishes per month as columns. One series, so no legend: the busiest month
 * carries its number, the rest show on hover or focus, and a table holds
 * every value for screen readers. An overall goal adds its monthly pace as a
 * dashed reference line.
 */
function MonthChart({ story, monthlyPace }: { story: YearStory; monthlyPace: number | null }) {
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(1, ...story.byMonth, monthlyPace ?? 0);
  const height = 160;
  const y = (v: number) => (v / max) * height;

  return (
    <figure className="rounded-2xl bg-surface p-5">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-display text-xl font-bold text-ink">Month by month</span>
        <span className="text-footnote text-muted">Titles finished</span>
      </figcaption>

      <div className="relative mt-8" aria-hidden>
        <div className="relative flex items-end justify-between gap-0.5" style={{ height }}>
          {monthlyPace != null && monthlyPace > 0 && (
            <div className="pointer-events-none absolute inset-x-0 z-10" style={{ bottom: y(monthlyPace) }}>
              <div className="border-t-[1.5px] border-dashed border-muted" />
              <span className="absolute -top-5 right-0 bg-surface pl-1 text-caption2 font-medium text-muted">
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
              className="group relative flex h-full flex-1 cursor-default items-end justify-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
            >
              {count > 0 && (
                <div
                  className={`w-full max-w-6 rounded-t-[4px] transition-opacity ${active != null && active !== m ? "opacity-50" : ""} bg-accent`}
                  style={{ height: Math.max(2, y(count)) }}
                />
              )}
              {m === story.busiestMonth && active == null && (
                <span className="absolute text-footnote font-semibold tabular-nums text-ink" style={{ bottom: y(count) + 4 }}>
                  {count}
                </span>
              )}
              {active === m && (
                <span
                  className={`absolute z-20 whitespace-nowrap rounded-lg bg-ink px-2.5 py-1.5 text-footnote text-paper shadow-lg ${m > 8 ? "right-0" : m < 3 ? "left-0" : ""}`}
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
        <p className="mt-4 text-subhead text-body">
          {MONTHS[story.busiestMonth]} was your busiest month, with {story.byMonth[story.busiestMonth]}{" "}
          {story.byMonth[story.busiestMonth] === 1 ? "finish" : "finishes"}.
        </p>
      )}
    </figure>
  );
}

function CoverRow({ items }: { items: StoryItem[] }) {
  return (
    <ol className="grid max-w-3xl grid-cols-3 gap-3 sm:grid-cols-5">
      {items.map((item, i) => (
        <li key={item.id}>
          <div className="relative aspect-[2/3] overflow-hidden rounded-xl bg-ivory">
            <CoverImage src={item.cover_url} title={item.title} sizes="(max-width: 640px) 30vw, 160px" />
            <span className="absolute left-1.5 top-1.5 flex h-6 min-w-6 items-center justify-center rounded-full bg-paper/90 px-1.5 text-caption2 font-bold text-ink">
              {i + 1}
            </span>
          </div>
          <p className="mt-2 line-clamp-2 text-footnote font-semibold text-ink">{item.title}</p>
          <p className="mt-0.5 flex items-center gap-1 text-caption2 text-muted">
            <StarIcon className="h-3 w-3 text-star" aria-hidden /> {item.rating}/5 · {TYPE_ONE[item.media_type]}
          </p>
        </li>
      ))}
    </ol>
  );
}

function Bookend({ label, item }: { label: string; item: StoryItem }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-surface p-3">
      <div className="relative h-16 w-11 shrink-0 overflow-hidden rounded-lg bg-ivory">
        <CoverImage src={item.cover_url} title={item.title} sizes="44px" />
      </div>
      <div className="min-w-0">
        <p className="text-footnote text-muted">{label}</p>
        <p className="truncate text-subhead font-semibold text-ink">{item.title}</p>
        <p className="text-footnote text-muted">{TYPE_ONE[item.media_type]} · {shortDate(item.completed_at!)}</p>
      </div>
    </div>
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

  return (
    <div className="space-y-8">
      <section aria-label="The year in numbers">
        <h2 className="font-display text-2xl font-bold text-ink">
          {story.finished.length} {story.finished.length === 1 ? "title" : "titles"} finished.
        </h2>
        <p className="mt-1 text-subhead text-muted">
          {story.averageRating != null ? `You rated them ${story.averageRating.toFixed(1)}/5 on average.` : "None of them rated yet."}
        </p>
        <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Tile label="Finished" value={fmt(story.finished.length)} detail={typeEntries.map((t) => `${story.byType[t]} ${TYPE_LABEL[t].toLowerCase()}`).join(" · ") || undefined} />
          <Tile
            label="Hours played"
            value={story.hoursPlayed != null ? fmt(story.hoursPlayed) : "–"}
            detail={story.hoursFrom ? HOURS_FROM[story.hoursFrom] : "Log game sessions to count them"}
          />
          <Tile label="Episodes" value={fmt(story.episodesWatched)} detail="From your watch history" />
          <Tile label="Active days" value={fmt(story.activeDays)} detail="Days with something logged" />
        </dl>
      </section>

      <MonthChart story={story} monthlyPace={overall ? overall.target / 12 : null} />

      {goals.length > 0 && (
        <section className="rounded-2xl bg-surface p-5">
          <h2 className="mb-4 font-display text-xl font-bold text-ink">Goals</h2>
          <GoalBars goals={goals} items={story.finished} />
        </section>
      )}

      {story.topRated.length > 0 && (
        <section>
          <h2 className="mb-3 font-display text-xl font-bold text-ink">Your highest rated</h2>
          <CoverRow items={story.topRated} />
        </section>
      )}

      <PlaytimeSection playtime={playtime} period={String(story.year)} />

      <div className="grid gap-3 sm:grid-cols-2">
        {story.busiestDay && (
          <div className="rounded-2xl bg-surface p-4">
            <p className="text-footnote text-muted">Busiest day</p>
            <p className="mt-1 font-display text-xl font-bold text-ink">{shortDate(story.busiestDay.date)}</p>
            <p className="text-footnote text-muted">{story.busiestDay.count} things logged</p>
          </div>
        )}
        {story.topGenres.length > 0 && (
          <div className="rounded-2xl bg-surface p-4">
            <p className="text-footnote text-muted">Top genres</p>
            <ol className="mt-1 space-y-0.5">
              {story.topGenres.map((g) => (
                <li key={g.genre} className="flex justify-between gap-3 text-subhead">
                  <span className="font-semibold text-ink">{g.genre}</span>
                  <span className="tabular-nums text-muted">{g.count}</span>
                </li>
              ))}
            </ol>
          </div>
        )}
        {story.first && <Bookend label="First finish" item={story.first} />}
        {story.last && <Bookend label="Latest finish" item={story.last} />}
      </div>

      <p className="text-footnote leading-relaxed text-muted">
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
    <section className="rounded-2xl bg-surface p-6">
      <h2 className="font-display text-2xl font-bold text-ink">
        {current ? "Your year is just getting started." : `Not much logged in ${story.year}.`}
      </h2>
      <p className="mt-2 text-subhead text-body">
        {current
          ? `Log ${left} more ${left === 1 ? "thing" : "things"} (finishes, diary entries or episodes) and your Year in Backlog fills in here.`
          : `The full story needs at least ${UNLOCK_AT} things logged. This year has ${story.activity}.`}
      </p>
      <div
        className="mt-4 h-2 rounded-full bg-line"
        role="progressbar"
        aria-label="Year in Backlog unlock"
        aria-valuemin={0}
        aria-valuemax={UNLOCK_AT}
        aria-valuenow={story.activity}
      >
        <div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, (story.activity / UNLOCK_AT) * 100)}%` }} />
      </div>
      <p className="mt-1.5 text-footnote tabular-nums text-muted">{story.activity} of {UNLOCK_AT}</p>
      {current && (
        <div className="mt-5 flex flex-wrap gap-2">
          <Link href="/diary" className="min-h-11 rounded-full bg-accent-fill px-5 py-2.5 text-subhead font-medium text-white hover:bg-accent-fill-hover">Open your diary</Link>
          <Link href="/library" className="min-h-11 rounded-full bg-ivory px-5 py-2.5 text-subhead font-medium text-accent">Go to library</Link>
        </div>
      )}
    </section>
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
      <div role="status" className="rounded-2xl bg-surface p-6">
        <p className="text-subhead text-body">Your year couldn&rsquo;t load. Check your connection and try again.</p>
        <button type="button" onClick={() => { setState({ data: null, error: false }); setAttempt((n) => n + 1); }} className="mt-4 min-h-11 rounded-full bg-accent-fill px-5 text-white">
          Retry
        </button>
      </div>
    );
  }
  if (!story || !playtime || !state.data) return <p role="status" className="py-10 text-muted">Loading your year…</p>;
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
    <div className="space-y-7 pb-8 pt-10 sm:pt-12">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link href="/" className="text-sm text-accent">← Up Next</Link>
          <h1 className="mt-3 font-display text-3xl font-bold tracking-tight text-ink">Your {year} in Backlog</h1>
          <p className="mt-1 text-sm text-muted">
            {year === thisYear ? "The year so far: what you finished, and what stood out." : "What you finished, and what stood out."}
          </p>
        </div>
        {years.length > 1 && (
          <label className="text-xs text-muted">
            Year
            <select
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
              className="mt-1 block min-h-11 rounded-xl bg-ivory px-3 text-sm text-ink"
            >
              {years.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          </label>
        )}
      </header>
      {session && <YearContent key={session.user.id + year} userId={session.user.id} year={year} onYears={setYears} />}
    </div>
  );
}
