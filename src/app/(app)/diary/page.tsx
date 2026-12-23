"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/lib/backlog-store";
import { supabase } from "@/lib/supabase";
import { currentRecapMonth } from "@/lib/recap-month";
import {
  buildDiaryMonth,
  DIARY_VERB,
  type DiaryEvent,
} from "@/lib/diary";
import { deleteDiaryEntry, loadDiaryMonth } from "@/lib/diary-data";
import { toast } from "@/lib/toast-bus";
import { CoverImage } from "@/components/CoverImage";
import { DayGroup, MonthGrid, MonthStepper } from "@/components/MonthGrid";
import { StarRating } from "@/components/StarRating";
import { ClockIcon, TrashIcon } from "@/components/icons";
import { EmptyState, Notice } from "@/components/ui/Feedback";
import { ListRow } from "@/components/ui/List";
import { PageHeader, useIsDesktop } from "@/components/ui/PageHeader";

const TYPE_LABEL = { game: "Game", movie: "Film", series: "Series", anime: "Anime" } as const;

function dayLabel(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", {
    weekday: "long", day: "numeric", month: "long", timeZone: "UTC",
  });
}

function EventRow({ event, onDelete }: { event: DiaryEvent; onDelete?: () => void }) {
  return (
    <li className="list-row list-row-poster items-start py-3">
      <div className="relative h-15 w-10 shrink-0 overflow-hidden rounded-thumb bg-fill shadow-poster">
        <CoverImage src={event.item.cover_url} title={event.item.title} sizes="40px" />
      </div>
      <div className={`min-w-0 flex-1 ${event.rating == null && !event.note ? "self-center" : ""}`}>
        <p className="line-clamp-2 font-semibold">{event.item.title}</p>
        <p className="type-secondary">
          {DIARY_VERB[event.kind]} · {TYPE_LABEL[event.item.media_type]}
          {event.detail ? ` · ${event.detail}` : ""}
        </p>
        {event.rating != null && <div className="mt-1"><StarRating value={event.rating} size={12} /></div>}
        {event.note && <p className="type-secondary mt-1 whitespace-pre-line text-body">{event.note}</p>}
      </div>
      {onDelete && (
        <button
          type="button"
          onClick={onDelete}
          aria-label={`Delete this entry for ${event.item.title}`}
          className="-mr-2.5 flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center self-center rounded-full text-muted hover:text-danger active:bg-fill active:text-danger"
        >
          <TrashIcon aria-hidden className="h-5 w-5 lg:h-[18px] lg:w-[18px]" />
        </button>
      )}
    </li>
  );
}

function MonthContent({ userId, month, stepper }: { userId: string; month: string; stepper: React.ReactNode }) {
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

  if (state.error || !state.data) {
    return (
      <div className="grid items-start gap-6 lg:grid-cols-[25rem_minmax(0,1fr)] lg:gap-8">
        <div className="space-y-2">
          {stepper}
          {!state.error && <div aria-hidden className="aspect-[7/9] rounded-group bg-fill motion-safe:animate-pulse" />}
        </div>
        {state.error ? (
          <Notice
            kind="error"
            action={
              <button
                type="button"
                onClick={() => { setState({ data: null, error: false }); setAttempt((n) => n + 1); }}
                className="btn"
              >
                Retry
              </button>
            }
          >
            Your diary couldn’t load. Check your connection and try again.
          </Notice>
        ) : (
          <div role="status">
            <span className="sr-only">Loading your diary…</span>
            <div aria-hidden className="space-y-6 motion-safe:animate-pulse">
              {[0, 1, 2].map((n) => (
                <div key={n}>
                  <div className="mb-2 h-5 w-40 rounded bg-fill" />
                  <div className="h-[5.25rem] rounded-group bg-fill" />
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  const shown = selected ? days.filter((d) => d.date === selected) : days;
  const total = days.reduce((n, d) => n + d.events.length, 0);

  const wholeMonth = selected && (
    <button type="button" onClick={() => setSelected(null)} className="btn-plain">Show the whole month</button>
  );

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[25rem_minmax(0,1fr)] lg:gap-8">
      <div className="space-y-2 lg:sticky lg:top-6">
        {stepper}
        <MonthGrid
          month={month}
          days={days.map((d) => ({ date: d.date, count: d.events.length, title: d.events[0].item.title, coverUrl: d.events[0].item.cover_url }))}
          today={new Date().toISOString().slice(0, 10)}
          selected={selected}
          onSelect={(d) => setSelected(selected === d ? null : d)}
          label="diary"
          noun={["entry", "entries"]}
          dayLabel={dayLabel}
        />
        <p className="type-footnote pt-2">
          {total
            ? `${total} ${total === 1 ? "entry" : "entries"} on ${days.length} ${days.length === 1 ? "day" : "days"}.`
            : "Nothing logged this month yet."}{" "}
          Only you can see your diary.
        </p>
      </div>
      <div className="min-w-0 space-y-6 lg:pt-1.5">
        <div className="list-group lg:hidden">
          <ListRow href="/recap" icon={<ClockIcon />} title="Monthly recap" opens />
        </div>
        {shown.length === 0 ? (
          <EmptyState title="A blank page." action={wholeMonth}>
            Log a film or a game session from its page, or tick off episodes. Finishes show up here too.
          </EmptyState>
        ) : (
          shown.map((day, i) => (
            <DayGroup key={day.date} id={`day-${day.date}`} heading={dayLabel(day.date)} trailing={i === 0 && wholeMonth}>
              {day.events.map((event) => (
                <EventRow
                  key={event.key}
                  event={event}
                  onDelete={event.entryId ? () => void remove(event) : undefined}
                />
              ))}
            </DayGroup>
          ))
        )}
      </div>
    </div>
  );
}

export default function DiaryPage() {
  const { session } = useAuth();
  const desktop = useIsDesktop();
  const thisMonth = currentRecapMonth();
  const [month, setMonth] = useState(thisMonth);
  const stepper = <MonthStepper month={month} onChange={setMonth} max={thisMonth} />;
  return (
    <div className="space-y-5 pb-8">
      <PageHeader
        title="Diary"
        subtitle="What you watched, played and finished, day by day."
        back={{ label: "Back to Up Next", href: "/" }}
        actions={desktop && <Link href="/recap" className="btn">Monthly recap</Link>}
      />
      {session && <MonthContent key={session.user.id + month} userId={session.user.id} month={month} stepper={stepper} />}
    </div>
  );
}
