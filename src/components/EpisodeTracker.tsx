"use client";

import { useEffect, useRef, useState } from "react";
import { useAuth, type UpdatePatch } from "@/lib/backlog-store";
import { supabase } from "@/lib/supabase";
import { formatDate, todayISODate } from "@/lib/format";
import { episodeLabel, nextWatchEpisodes, type WatchEpisode, type WatchInput, type WatchSession } from "@/lib/watch-history";
import type { BacklogItem } from "@/lib/types";
import { useEpisodeCatalogue } from "@/lib/use-episode-catalogue";
import { ListGroup } from "./ui/List";
import { PullDown } from "./ui/Controls";

/** A number at the end of a row, without the browser's arrows, which push it off centre. */
export const numberField =
  "value-field [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none";

/**
 * Where you are in a show, the "Watched tonight" form and the watch history.
 * On its own the form is the job, so its button is the filled one. The title
 * sheet passes `children` to place the three parts itself; `place` is then a
 * bare row for the first group, and logging is a plain row.
 */
export function EpisodeTracker({ item, disabled, onTrack, children }: {
  item: BacklogItem; disabled: boolean;
  onTrack: (patch: UpdatePatch, progress: number) => Promise<{ error: string | null }>;
  children?: (parts: { place: React.ReactNode; form: React.ReactNode; history: React.ReactNode }) => React.ReactNode;
}) {
  const { session } = useAuth();
  const userId = session?.user.id;
  const { catalogue, loading: catalogueLoading } = useEpisodeCatalogue(item);
  const [sessions, setSessions] = useState<WatchSession[]>([]);
  const [historyState, setHistoryState] = useState<"loading" | "ready" | "error">("loading");
  const [revision, setRevision] = useState(0);
  const [limit, setLimit] = useState(20);
  const [count, setCount] = useState("1");
  const [date, setDate] = useState(todayISODate);
  const [rewatch, setRewatch] = useState(false);
  const [rewatchOrdinal, setRewatchOrdinal] = useState("1");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const pending = useRef<{ signature: string; input: WatchInput } | null>(null);
  const saving = useRef(false);
  const progress = item.progress ?? 0;
  const total = catalogue?.length || item.meta?.episodes || null;

  useEffect(() => {
    if (!userId) return;
    let alive = true;
    void supabase.from("episode_watch_sessions").select("id,item_id,watched_on,episodes,is_rewatch,progress_before,progress_after,created_at")
      .eq("user_id", userId).eq("item_id", item.id).order("created_at", { ascending: false }).limit(limit)
      .then(({ data, error }) => {
        if (!alive) return;
        if (error) setHistoryState("error");
        else { setSessions(data ?? []); setHistoryState("ready"); }
      }, () => { if (alive) setHistoryState("error"); });
    return () => { alive = false; };
  }, [item.id, item.updated_at, userId, revision, limit]);

  let episodes: WatchEpisode[] = [];
  let validation: string | null = null;
  try {
    if (rewatch) {
      const ordinal = Number(rewatchOrdinal);
      if (!Number.isSafeInteger(ordinal) || ordinal < 1 || ordinal > progress) throw new Error("Choose an episode you have already watched.");
      episodes = [catalogue?.find((episode) => episode.ordinal === ordinal) ?? { ordinal, season: null, number: ordinal, title: null }];
    } else episodes = nextWatchEpisodes(progress, Number(count), catalogue, total);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) || date > todayISODate())
      throw new Error("Choose today or an earlier watch date.");
  } catch (cause) { validation = cause instanceof Error ? cause.message : "Check the episode count."; }
  const next = catalogue?.find((episode) => episode.ordinal === progress + 1);
  const last = catalogue?.find((episode) => episode.ordinal === progress);
  const range = episodes.length ? `${episodeLabel(episodes[0])}${episodes.length > 1 ? ` → ${episodeLabel(episodes.at(-1)!)}` : ""}` : null;
  const historyLabel = (episode: WatchEpisode) => episodeLabel(episode.season == null ? catalogue?.find((row) => row.ordinal === episode.ordinal) ?? episode : episode);
  const blocked = disabled || busy;

  async function log() {
    if (blocked || saving.current || validation) return;
    saving.current = true; setBusy(true); setError(null); setNotice(null);
    const signature = JSON.stringify({ date, episodes, rewatch });
    if (pending.current?.signature !== signature) pending.current = {
      signature, input: { requestId: crypto.randomUUID(), watchedOn: date, episodes, rewatch },
    };
    try {
      const result = await onTrack({ watch: pending.current.input }, progress + (rewatch ? 0 : episodes.length));
      if (result.error) { setError(readableError(result.error)); return; }
      pending.current = null;
      setNotice(`${episodes.length === 1 ? "Episode" : `${episodes.length} episodes`} logged for ${formatDate(date)}${rewatch ? " · rewatch" : ""}.`);
      setCount("1"); setHistoryState("loading"); setRevision((value) => value + 1);
    } catch { setError("Couldn't save your watch log. Your choices are still here—try again."); }
    finally { saving.current = false; setBusy(false); }
  }

  async function undo(latest: WatchSession) {
    if (blocked || saving.current) return;
    saving.current = true; setBusy(true); setError(null); setNotice(null);
    try {
      const result = await onTrack({ undoWatch: latest.id }, latest.progress_before);
      if (result.error) setError(readableError(result.error));
      else { pending.current = null; setHistoryState("loading"); setRevision((value) => value + 1); setNotice("Latest watch log undone."); }
    } catch { setError("Couldn't undo this log. Try again."); }
    finally { saving.current = false; setBusy(false); }
  }

  const logLabel = busy ? "Saving…" : rewatch ? "Log rewatch" : `Log ${episodes.length || 1} ${episodes.length <= 1 ? "episode" : "episodes"}`;
  const rangeLine = validation ?? (range && `${range}${rewatch ? " · rewatch, keeps your current place" : ""}`);
  const messages = (disabled && !busy) || error || notice ? <>
    {disabled && !busy && <p>Save or discard your other edits before logging episodes.</p>}
    {error && <p role="alert" className="text-danger">{error}</p>}
    {notice && <p role="status" className="text-done">{notice}</p>}
  </> : null;

  const place = <div className="list-row py-3">
    <div className="min-w-0">
      <p className="font-semibold">{next ? `Up next · ${episodeLabel(next)}` : total && progress >= total ? "Caught up" : `Up next · Episode ${progress + 1}`}</p>
      {next?.title && <p className="type-secondary">{next.title}</p>}
      <p className="type-footnote mt-px">{last ? `Last watched · ${episodeLabel(last)} · ` : ""}{progress} episodes watched</p>
      {item.media_type === "series" && !catalogue?.length && <p className="type-footnote mt-px">{catalogueLoading ? "Loading season details…" : "Season details unavailable. You can still log by episode count."}</p>}
    </div>
  </div>;

  const form = <div>
    <ListGroup heading="Watched tonight" footnote={children ? messages : rangeLine || messages ? <>{rangeLine && <p>{rangeLine}</p>}{messages}</> : undefined}>
      <label className="form-row">
        <span className="form-label">Rewatch</span>
        <input type="checkbox" className="switch" checked={rewatch} disabled={blocked || progress < 1} onChange={(event) => { setRewatch(event.target.checked); setError(null); }} />
      </label>
      {!(rewatch && catalogue?.length) && <label className="form-row">
        <span className="form-label">{rewatch ? "Episode to rewatch" : "Episodes watched"}</span>
        <input className={numberField} type="number" inputMode="numeric" min={1} max={rewatch ? progress : Math.min(100, total ? Math.max(0, total - progress) : 100)} step={1}
          value={rewatch ? rewatchOrdinal : count} disabled={blocked} onChange={(event) => rewatch ? setRewatchOrdinal(event.target.value) : setCount(event.target.value)} />
      </label>}
      <label className="form-row">
        <span className="form-label">Watched on</span>
        <input className="value-field" type="date" value={date} max={todayISODate()} disabled={blocked} onChange={(event) => setDate(event.target.value)} />
      </label>
      {!!catalogue?.length && <label className="form-row flex-nowrap">
        <span className="form-label max-w-[45%] shrink-0">{rewatch ? "Choose an episode" : "Last episode watched"}</span>
        <PullDown aria-label={rewatch ? "Choose an episode" : "Last episode watched"} value={!rewatch && !episodes.length ? "" : rewatch ? rewatchOrdinal : String(progress + Number(count))} disabled={blocked}
          onChange={(event) => rewatch ? setRewatchOrdinal(event.target.value) : setCount(String(Number(event.target.value) - progress))}>
          <option value="" disabled>Choose an episode</option>
          {[...new Set(catalogue.map((episode) => episode.season))].map((season) => <optgroup key={season ?? "unknown"} label={season == null ? "Episodes" : `Season ${season}`}>
            {catalogue.filter((episode) => episode.season === season && (rewatch ? episode.ordinal <= progress : episode.ordinal > progress && episode.ordinal <= progress + 100))
              .map((episode) => <option key={episode.ordinal} value={episode.ordinal}>{episodeLabel(episode)}{episode.title ? ` · ${episode.title}` : ""}</option>)}
          </optgroup>)}
        </PullDown>
      </label>}
      {children && <div className="list-row flex-col gap-0 p-0">
        {rangeLine && <p className="type-footnote px-4 pt-3 text-center">{rangeLine}</p>}
        <button type="button" onClick={() => void log()} disabled={blocked || !!validation}
          className="min-h-12 w-full cursor-pointer font-semibold text-accent hover:opacity-65 focus-visible:-outline-offset-4 disabled:cursor-default disabled:text-muted disabled:opacity-100 lg:min-h-10">{logLabel}</button>
      </div>}
    </ListGroup>
    {!children && <button type="button" onClick={() => void log()} disabled={blocked || !!validation} className="btn btn-prominent btn-large mt-4 w-full">{logLabel}</button>}
  </div>;

  const loadOlder = historyState === "ready" && sessions.length >= limit;
  const history = <ListGroup as="ul" heading="Watch history" trailing="Only you can see this">
    {historyState === "loading" && <li className="list-row text-muted" role="status">Loading watch history…</li>}
    {historyState === "error" && <li className="list-row" role="alert"><span className="min-w-0 flex-1">Couldn’t load watch history.</span> <button type="button" onClick={() => { setHistoryState("loading"); setRevision((value) => value + 1); }} className="btn-plain">Try again</button></li>}
    {historyState === "ready" && sessions.length === 0 && <li className="list-row type-secondary py-3">Your next watch goes here. Existing progress has no recorded watch dates.</li>}
    {historyState === "ready" && sessions.map((log, index) => <li key={log.id} className="list-row items-start py-3">
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{historyLabel(log.episodes[0])}{log.episodes.length > 1 ? ` → ${historyLabel(log.episodes.at(-1)!)}` : ""}{log.is_rewatch ? " · Rewatch" : ""}</p>
        <p className="type-secondary">{formatDate(log.watched_on)} · {log.episodes.length} {log.episodes.length === 1 ? "episode" : "episodes"}</p>
        {log.episodes.length === 1 && log.episodes[0].title && <p className="type-footnote mt-px">{log.episodes[0].title}</p>}
        {log.episodes.length > 1 && <details className="group/eps type-footnote -mb-2.5">
          <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-1.5 pr-3 lg:min-h-8 [&::-webkit-details-marker]:hidden">
            <span aria-hidden className="border-y-4 border-l-[6px] border-y-transparent border-l-current group-open/eps:rotate-90 motion-safe:transition-transform" />
            View episodes
          </summary>
          <ul className="pb-2">{log.episodes.map((episode) => <li key={episode.ordinal} className="py-1">{historyLabel(episode)}{episode.title ? ` · ${episode.title}` : ""}</li>)}</ul>
        </details>}
      </div>
      {index === 0 && <button type="button" disabled={blocked || progress !== log.progress_after} onClick={() => void undo(log)} className="btn-plain" aria-label="Undo latest watch log">Undo</button>}
    </li>)}
    {loadOlder && <li><button type="button" onClick={() => setLimit((value) => value + 20)} className="list-row text-accent">Show older logs</button></li>}
  </ListGroup>;

  if (children) return children({ place, form, history });
  return <section aria-label="Episode tracking" className="mt-6 space-y-6">
    <ListGroup>{place}</ListGroup>
    {form}
    {history}
  </section>;
}

function readableError(message: string) {
  if (/schema cache|does not exist|could not find.*function/i.test(message)) return "Episode logging isn't available yet. Your progress hasn't changed.";
  if (/Progress changed|already|Choose|Invalid|Title unavailable|Log the next|request has/i.test(message)) return message;
  return "Couldn't save your watch log. Your choices are still here—try again.";
}
