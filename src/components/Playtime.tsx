import { CoverImage } from "@/components/CoverImage";
import { formatMinutes } from "@/lib/diary";
import type { Playtime } from "@/lib/playtime";
import { steamCover } from "@/lib/steam-client";

const SHOWN = 5;
const hours = (n: number) => `${n.toLocaleString("en-GB", { maximumFractionDigits: n >= 100 ? 0 : 1 })} h`;
const count = (n: number, more = false) => `${n}${more ? " more" : ""} ${n === 1 ? "game" : "games"}`;

function Row({ title, coverUrl, isPrivate, time, note }: { title: string; coverUrl: string | null; isPrivate: boolean; time: string; note?: string }) {
  return (
    <li className="flex items-center gap-3 px-4 py-2.5">
      <span className="relative h-14 w-[38px] shrink-0 overflow-hidden rounded-md bg-ivory">
        <CoverImage src={coverUrl} title={title} sizes="38px" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-subhead font-medium text-ink">{title}</span>
        {isPrivate && <span className="block text-footnote text-muted">Private</span>}
      </span>
      <span className="shrink-0 text-right">
        <span className="block text-subhead font-semibold tabular-nums text-ink">{time}</span>
        {note && <span className="block text-caption2 text-muted">{note}</span>}
      </span>
    </li>
  );
}

/**
 * Time played in a month or year. Logged sessions come first; games only Steam
 * knows about sit below with their all-time hours, never added to the total.
 */
export function PlaytimeSection({ playtime, period }: { playtime: Playtime; period: string }) {
  const { games, steamOnly, minutes } = playtime;
  if (!games.length && !steamOnly.length) return null;
  const list = "mt-3 divide-y divide-line overflow-hidden rounded-xl bg-surface";
  return (
    <section aria-labelledby="time-played" className="space-y-6">
      <div>
        <h2 id="time-played" className="font-display text-xl font-bold text-ink">Time played</h2>
        {games.length > 0 ? (
          <>
            <p className="mt-1 text-subhead text-muted">
              {formatMinutes(minutes)} across {count(games.length)}, from your diary.
            </p>
            <ol className={list}>
              {games.slice(0, SHOWN).map((g) => (
                <Row key={g.id} title={g.title} coverUrl={g.coverUrl} isPrivate={g.isPrivate} time={formatMinutes(g.minutes)} />
              ))}
            </ol>
            {games.length > SHOWN && <p className="mt-2 text-footnote text-muted">And {count(games.length - SHOWN, true)}.</p>}
          </>
        ) : (
          <p className="mt-1 text-subhead text-muted">No sessions in your diary for {period}.</p>
        )}
      </div>
      {steamOnly.length > 0 && (
        <div>
          <h3 className="font-display text-lg font-bold text-ink">{games.length > 0 ? "Also played on Steam" : "Played on Steam"}</h3>
          <p className="mt-1 text-subhead text-muted">
            {count(steamOnly.length, games.length > 0)} you last opened in {period}. Steam only shares all-time hours for{" "}
            {steamOnly.length === 1 ? "it" : "these"}.
          </p>
          <ol className={list}>
            {steamOnly.slice(0, SHOWN).map((g) => (
              <Row key={g.appid} title={g.title} coverUrl={g.coverUrl ?? steamCover(g.appid)} isPrivate={g.isPrivate} time={hours(g.hours)} note="all time" />
            ))}
          </ol>
          {steamOnly.length > SHOWN && <p className="mt-2 text-footnote text-muted">And {count(steamOnly.length - SHOWN, true)}.</p>}
        </div>
      )}
    </section>
  );
}
