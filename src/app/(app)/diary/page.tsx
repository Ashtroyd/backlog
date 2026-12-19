"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/lib/backlog-store";
import { supabase } from "@/lib/supabase";
import { currentRecapMonth, recapLabel } from "@/lib/recap-month";
import {
  buildDiaryMonth,
  DIARY_VERB,
  monthRange,
  shiftMonth,
  type DiaryDay,
  type DiaryEvent,
} from "@/lib/diary";
import { deleteDiaryEntry, loadDiaryMonth } from "@/lib/diary-data";
import { toast } from "@/lib/toast-bus";
import { CoverImage } from "@/components/CoverImage";
import { StarRating } from "@/components/StarRating";
import { ChevronLeftIcon, ChevronRightIcon, TrashIcon } from "@/components/icons";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const TYPE_LABEL = { game: "Game", movie: "Film", series: "Series", anime: "Anime" } as const;

function dayLabel(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", {
    weekday: "long", day: "numeric", month: "long", timeZone: "UTC",
  });
}

/** Month grid, Monday first: a cover thumbnail per day that has activity. */
function MonthGrid({
  month,
  days,
  selected,
  onSelect,
}: {
  month: string;
  days: DiaryDay[];
  selected: string | null;
  onSelect: (date: string) => void;
}) {
  const { first, days: count } = monthRange(month);
  const lead = (new Date(`${first}T00:00:00Z`).getUTCDay() + 6) % 7;
  const byDate = new Map(days.map((d) => [d.date, d]));
  const today = new Date().toISOString().slice(0, 10);
  const cells = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: count }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`),
  ];

  return (
    <div className="rounded-2xl bg-surface p-3 sm:p-4">
      <div className="grid grid-cols-7 gap-1 text-center text-caption2 font-medium text-muted" aria-hidden>
        {WEEKDAYS.map((d) => <span key={d} className="py-1">{d}</span>)}
      </div>
      <div className="mt-1 grid grid-cols-7 gap-1" role="group" aria-label={`${recapLabel(month)} diary`}>
        {cells.map((date, i) => {
          if (!date) return <span key={`pad-${i}`} aria-hidden />;
          const day = byDate.get(date);
          const top = day?.events[0];
          const more = day ? day.events.length - 1 : 0;
          const n = Number(date.slice(8));
          const isSelected = selected === date;
          return (
            <button
              key={date}
              type="button"
              disabled={!day}
              onClick={() => onSelect(date)}
              aria-pressed={day ? isSelected : undefined}
              aria-label={day ? `${dayLabel(date)}: ${day.events.length} ${day.events.length === 1 ? "entry" : "entries"}` : dayLabel(date)}
              className={`relative aspect-[2/3] overflow-hidden rounded-lg text-left transition-shadow ${
                day ? "bg-ivory" : "bg-transparent"
              } ${isSelected ? "ring-2 ring-accent ring-offset-2 ring-offset-surface" : ""}`}
            >
              {top && <CoverImage src={top.item.cover_url} title={top.item.title} sizes="64px" />}
              <span
                className={`absolute left-1 top-1 rounded px-1 text-caption2 font-semibold tabular-nums ${
                  top ? "bg-black/45 text-white backdrop-blur" : date === today ? "text-accent" : "text-muted"
                }`}
              >
                {n}
              </span>
              {more > 0 && (
                <span className="absolute bottom-1 right-1 rounded-full bg-black/55 px-1.5 text-caption2 font-semibold text-white backdrop-blur">
                  +{more}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function EventRow({ event, onDelete }: { event: DiaryEvent; onDelete?: () => void }) {
  return (
    <li className="flex items-start gap-3 px-4 py-3">
      <div className="relative aspect-[2/3] w-11 shrink-0 overflow-hidden rounded-md bg-ivory">
        <CoverImage src={event.item.cover_url} title={event.item.title} sizes="44px" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-caption2 font-medium text-muted">
          {DIARY_VERB[event.kind]} · {TYPE_LABEL[event.item.media_type]}
          {event.detail ? ` · ${event.detail}` : ""}
        </p>
        <p className="truncate text-subhead font-medium text-ink">{event.item.title}</p>
        {event.rating != null && <div className="mt-1"><StarRating value={event.rating} size={12} /></div>}
        {event.note && <p className="mt-1 whitespace-pre-line text-footnote text-body">{event.note}</p>}
      </div>
      {onDelete && (
        <button
          type="button"
          onClick={onDelete}
          aria-label={`Delete this entry for ${event.item.title}`}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted hover:bg-ivory hover:text-danger"
        >
          <TrashIcon className="h-[18px] w-[18px]" />
        </button>
      )}
    </li>
  );
}

function MonthContent({ userId, month }: { userId: string; month: string }) {
  const [state, setState] = useState<{
    data: Awaited<ReturnType<typeof loadDiaryMonth>> | null;
    error: boolean;
  }>({ data: null, error: false });
  const [attempt, setAttempt] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [hidden, setHidden] = useState<Set<string>>(new Set());

  useEffect(() => {
    let alive = true;
    loadDiaryMonth(supabase, userId, month).then(
      (data) => { if (alive) setState({ data, error: false }); },
      () => { if (alive) setState({ data: null, error: true }); },
    );
    return () => { alive = false; };
  }, [userId, month, attempt]);

  const days = useMemo(() => {
    if (!state.data) return [];
    const { entries, sessions, items } = state.data;
    return buildDiaryMonth(month, entries.filter((e) => !hidden.has(e.id)), sessions, items);
  }, [state.data, month, hidden]);

  async function remove(event: DiaryEvent) {
    const id = event.entryId;
    if (!id) return;
    setHidden((prev) => new Set(prev).add(id));
    const result = await deleteDiaryEntry(supabase, id);
    if (result.error) {
      setHidden((prev) => { const next = new Set(prev); next.delete(id); return next; });
      toast("error", "Couldn't delete that entry. Try again.");
    } else {
      toast("success", "Entry deleted. Your library is unchanged.");
    }
  }

  if (state.error) {
    return (
      <div role="status" className="rounded-2xl bg-surface p-6">
        <p className="text-subhead text-body">Your diary couldn’t load. Check your connection and try again.</p>
        <button
          type="button"
          onClick={() => { setState({ data: null, error: false }); setAttempt((n) => n + 1); }}
          className="mt-4 min-h-11 rounded-full bg-accent-fill px-5 text-subhead font-semibold text-white"
        >
          Retry
        </button>
      </div>
    );
  }
  if (!state.data) return <p role="status" className="py-10 text-subhead text-muted">Loading your diary…</p>;

  const shown = selected ? days.filter((d) => d.date === selected) : days;
  const total = days.reduce((n, d) => n + d.events.length, 0);

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,420px)_1fr]">
      <div>
        <MonthGrid month={month} days={days} selected={selected} onSelect={(d) => setSelected(selected === d ? null : d)} />
        <p className="mt-3 text-footnote text-muted">
          {total
            ? `${total} ${total === 1 ? "entry" : "entries"} on ${days.length} ${days.length === 1 ? "day" : "days"}.`
            : "Nothing logged this month yet."}{" "}
          Only you can see your diary.
        </p>
      </div>
      <div className="space-y-5">
        {selected && (
          <button type="button" onClick={() => setSelected(null)} className="min-h-11 text-subhead font-medium text-accent">
            Show the whole month
          </button>
        )}
        {shown.length === 0 ? (
          <div className="rounded-2xl bg-surface p-6">
            <p className="font-display text-lg font-bold text-ink">A blank page.</p>
            <p className="mt-1 text-subhead text-muted">
              Log a film or a game session from its page, or tick off episodes. Finishes show up here too.
            </p>
          </div>
        ) : (
          shown.map((day) => (
            <section key={day.date} aria-labelledby={`day-${day.date}`}>
              <h2 id={`day-${day.date}`} className="mb-2 text-footnote font-semibold uppercase tracking-wide text-muted">
                {dayLabel(day.date)}
              </h2>
              <ul className="divide-y divide-line overflow-hidden rounded-xl bg-surface">
                {day.events.map((event) => (
                  <EventRow
                    key={event.key}
                    event={event}
                    onDelete={event.entryId ? () => void remove(event) : undefined}
                  />
                ))}
              </ul>
            </section>
          ))
        )}
      </div>
    </div>
  );
}

export default function DiaryPage() {
  const { session } = useAuth();
  const thisMonth = currentRecapMonth();
  const [month, setMonth] = useState(thisMonth);
  return (
    <div className="space-y-6 pb-8 pt-10 sm:pt-12">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl font-bold tracking-tight text-ink">Diary</h1>
          <p className="mt-1 text-subhead text-muted">What you watched, played and finished, day by day.</p>
        </div>
        <Link href="/recap" className="min-h-11 rounded-full bg-ivory px-5 py-2.5 text-subhead font-medium text-accent">
          Monthly recap →
        </Link>
      </header>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setMonth((m) => shiftMonth(m, -1))}
          aria-label="Previous month"
          className="flex h-11 w-11 items-center justify-center rounded-full text-accent hover:bg-ivory"
        >
          <ChevronLeftIcon className="h-5 w-5" />
        </button>
        <p className="min-w-40 text-center font-display text-xl font-bold text-ink" aria-live="polite">
          {recapLabel(month)}
        </p>
        <button
          type="button"
          onClick={() => setMonth((m) => shiftMonth(m, 1))}
          disabled={month >= thisMonth}
          aria-label="Next month"
          className="flex h-11 w-11 items-center justify-center rounded-full text-accent hover:bg-ivory disabled:opacity-30"
        >
          <ChevronRightIcon className="h-5 w-5" />
        </button>
      </div>
      {session && <MonthContent key={session.user.id + month} userId={session.user.id} month={month} />}
    </div>
  );
}
