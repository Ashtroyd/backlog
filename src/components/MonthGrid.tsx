import { monthRange, shiftMonth } from "@/lib/diary";
import { recapLabel } from "@/lib/recap-month";
import { CoverImage } from "./CoverImage";
import { ChevronLeftIcon, ChevronRightIcon } from "./icons";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/**
 * The grid beside its list, once both fit: with large text they stack.
 * Needs `@container` on an element around it.
 */
export const MONTH_COLUMNS = "grid items-start gap-6 lg:@min-[43rem]:grid-cols-[25rem_minmax(0,1fr)] lg:gap-8";
export const MONTH_STICKY = "min-w-0 lg:@min-[43rem]:sticky lg:@min-[43rem]:top-6";

export type MonthGridDay = { date: string; count: number; title: string; coverUrl: string | null };

/** "December 2026" with the two chevrons that change it. */
export function MonthStepper({ month, onChange, min, max }: {
  month: string;
  onChange: (month: string) => void;
  min?: string;
  max?: string;
}) {
  const arrow = "flex h-11 w-11 cursor-pointer items-center justify-center rounded-full text-accent-icon hover:bg-fill active:bg-fill-strong disabled:cursor-default disabled:bg-transparent disabled:opacity-30 lg:h-8 lg:w-8";
  return (
    <div className="flex items-center">
      <p className="min-w-0 flex-1 text-[1.0625rem] font-semibold leading-snug text-ink" aria-live="polite">{recapLabel(month)}</p>
      <button type="button" onClick={() => onChange(shiftMonth(month, -1))} disabled={min !== undefined && month <= min} aria-label="Previous month" className={arrow}>
        <ChevronLeftIcon aria-hidden className="h-5 w-5" />
      </button>
      <button type="button" onClick={() => onChange(shiftMonth(month, 1))} disabled={max !== undefined && month >= max} aria-label="Next month" className={`${arrow} -mr-3 lg:-mr-2`}>
        <ChevronRightIcon aria-hidden className="h-5 w-5" />
      </button>
    </div>
  );
}

/** One day's rows under its name. A page of these would shout at heading size. */
export function DayGroup({ id, heading, trailing, children }: {
  id: string;
  heading: string;
  trailing?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id}>
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h2 id={id} className="type-body font-semibold text-ink">{heading}</h2>
        {trailing}
      </div>
      <ul className="list-group">{children}</ul>
    </section>
  );
}

/** Month grid, Monday first: a cover thumbnail per day that has something on it. */
export function MonthGrid({
  month,
  days,
  today,
  selected,
  onSelect,
  label,
  noun,
  dayLabel,
}: {
  month: string;
  days: MonthGridDay[];
  /** YYYY-MM-DD, highlighted. */
  today: string;
  selected: string | null;
  onSelect: (date: string) => void;
  /** Names the grid, after the month: "diary", "releases". */
  label: string;
  /** What a day counts: ["entry", "entries"]. */
  noun: [one: string, many: string];
  dayLabel: (date: string) => string;
}) {
  const { first, days: count } = monthRange(month);
  const lead = (new Date(`${first}T00:00:00Z`).getUTCDay() + 6) % 7;
  const byDate = new Map(days.map((d) => [d.date, d]));
  const cells = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: count }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`),
  ];

  return (
    <div>
      <div className="grid grid-cols-7 gap-1 text-center text-caption2 font-medium text-muted" aria-hidden>
        {WEEKDAYS.map((d) => <span key={d} className="py-1">{d}</span>)}
      </div>
      <div className="mt-1 grid grid-cols-7 gap-1" role="group" aria-label={`${recapLabel(month)} ${label}`}>
        {cells.map((date, i) => {
          if (!date) return <span key={`pad-${i}`} aria-hidden />;
          const day = byDate.get(date);
          const more = day ? day.count - 1 : 0;
          const n = Number(date.slice(8));
          const isSelected = selected === date;
          const isToday = date === today;
          return (
            <button
              key={date}
              type="button"
              disabled={!day}
              onClick={() => onSelect(date)}
              aria-current={isToday ? "date" : undefined}
              aria-pressed={day ? isSelected : undefined}
              aria-label={day ? `${dayLabel(date)}: ${day.count} ${day.count === 1 ? noun[0] : noun[1]}` : dayLabel(date)}
              className={`relative aspect-[2/3] overflow-hidden rounded-thumb text-left ${
                day ? "cursor-pointer bg-fill shadow-poster active:opacity-80" : ""
              } ${isSelected ? "z-10 outline-2 outline-offset-2 outline-accent-icon" : ""}`}
            >
              {day && <CoverImage src={day.coverUrl} title={day.title} sizes="64px" />}
              <span
                className={`absolute left-1 top-1 flex h-5 min-w-5 items-center justify-center px-1 text-caption2 font-semibold tabular-nums ${
                  isToday ? "rounded-full bg-ink text-page" : day ? "rounded bg-black/55 text-white" : "text-muted"
                }`}
              >
                {n}
              </span>
              {more > 0 && (
                <span className="absolute bottom-1 right-1 rounded bg-black/55 px-1 py-0.5 text-caption2 font-semibold text-white">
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
