import { CoverImage } from "@/components/CoverImage";
import { ListRow } from "@/components/ui/List";
import { formatMinutes } from "@/lib/diary";
import type { Playtime } from "@/lib/playtime";
import { steamCover } from "@/lib/steam-client";

const SHOWN = 5;
const hours = (n: number) => `${n.toLocaleString("en-GB", { maximumFractionDigits: n >= 100 ? 0 : 1 })} h`;
const count = (n: number, more = false) => `${n}${more ? " more" : ""} ${n === 1 ? "game" : "games"}`;

function Row({ title, coverUrl, isPrivate, time, note }: { title: string; coverUrl: string | null; isPrivate: boolean; time: string; note?: string }) {
  return (
    <li>
      <ListRow
        wrap
        poster={<CoverImage src={coverUrl} title={title} sizes="40px" />}
        title={<span className="line-clamp-2 hyphens-auto break-words font-semibold">{title}</span>}
        detail={isPrivate && "Private"}
        trailing={
          <span className="text-right">
            <span className="block font-semibold tabular-nums">{time}</span>
            {note && <span className="block text-caption2 text-muted">{note}</span>}
          </span>
        }
      />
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
  return (
    <section aria-labelledby="time-played" className="space-y-7 lg:space-y-9">
      <div>
        <h2 id="time-played" className="type-heading text-ink">Time played</h2>
        {games.length > 0 ? (
          <>
            <p className="type-secondary mt-0.5 text-pretty">
              {formatMinutes(minutes)} across {count(games.length)}, from your diary.
            </p>
            <ol className="list-group mt-3">
              {games.slice(0, SHOWN).map((g) => (
                <Row key={g.id} title={g.title} coverUrl={g.coverUrl} isPrivate={g.isPrivate} time={formatMinutes(g.minutes)} />
              ))}
            </ol>
            {games.length > SHOWN && <p className="form-foot">And {count(games.length - SHOWN, true)}.</p>}
          </>
        ) : (
          <p className="type-secondary mt-0.5 text-pretty">No sessions in your diary for {period}.</p>
        )}
      </div>
      {steamOnly.length > 0 && (
        <div>
          <h3 className="type-heading text-ink">{games.length > 0 ? "Also played on Steam" : "Played on Steam"}</h3>
          <p className="type-secondary mt-0.5 text-pretty">
            {count(steamOnly.length, games.length > 0)} you last opened in {period}. Steam only shares all-time hours for{" "}
            {steamOnly.length === 1 ? "it" : "these"}.
          </p>
          <ol className="list-group mt-3">
            {steamOnly.slice(0, SHOWN).map((g) => (
              <Row key={g.appid} title={g.title} coverUrl={g.coverUrl ?? steamCover(g.appid)} isPrivate={g.isPrivate} time={hours(g.hours)} note="all time" />
            ))}
          </ol>
          {steamOnly.length > SHOWN && <p className="form-foot">And {count(steamOnly.length - SHOWN, true)}.</p>}
        </div>
      )}
    </section>
  );
}
