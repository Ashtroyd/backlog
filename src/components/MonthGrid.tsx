import { monthRange } from "@/lib/diary";
import { recapLabel } from "@/lib/recap-month";
import { CoverImage } from "./CoverImage";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export type MonthGridDay = { date: string; count: number; title: string; coverUrl: string | null };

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
    <div className="rounded-2xl bg-surface p-3 sm:p-4">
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
          return (
            <button
              key={date}
              type="button"
              disabled={!day}
              onClick={() => onSelect(date)}
              aria-current={date === today ? "date" : undefined}
              aria-pressed={day ? isSelected : undefined}
              aria-label={day ? `${dayLabel(date)}: ${day.count} ${day.count === 1 ? noun[0] : noun[1]}` : dayLabel(date)}
              className={`relative aspect-[2/3] overflow-hidden rounded-lg text-left transition-shadow ${
                day ? "bg-ivory" : "bg-transparent"
              } ${isSelected ? "ring-2 ring-accent ring-offset-2 ring-offset-surface" : ""}`}
            >
              {day && <CoverImage src={day.coverUrl} title={day.title} sizes="64px" />}
              <span
                className={`absolute left-1 top-1 rounded px-1 text-caption2 font-semibold tabular-nums ${
                  day ? "bg-black/45 text-white backdrop-blur" : date === today ? "text-accent" : "text-muted"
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
