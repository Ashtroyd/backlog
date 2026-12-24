"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/lib/backlog-store";
import {
  addSteamGame,
  AUTO_SYNC_AFTER_MS,
  dismissSteamGame,
  importSteamGames,
  linkSteam,
  loadSteamImport,
  loadSteamLink,
  loadSteamSuggestions,
  setPauseAfter,
  onSteamChange,
  onSteamOpen,
  openSteam,
  steamCover,
  syncSteam,
  unlinkSteam,
  type SteamLink,
} from "@/lib/steam-client";
import type { PlaytimeRow, planSteamImport } from "@/lib/steam-sync";
import { formatMinutes } from "@/lib/diary";
import { toast } from "@/lib/toast-bus";
import { useConfirm } from "./ConfirmDialog";
import { CoverImage } from "./CoverImage";
import { Modal } from "./Modal";
import { ROW_BUTTON } from "./SearchSheet";
import { Segmented } from "./ui/Controls";
import { Notice } from "./ui/Feedback";
import { ListGroup, SectionHeading } from "./ui/List";
import { SheetBar } from "./ui/SheetBar";

function ago(iso: string | null): string {
  if (!iso) return "not yet";
  const mins = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} hr${hours === 1 ? "" : "s"} ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

/** The Steam link for the signed-in user, kept fresh after syncs and link changes. */
function useSteamLink(userId: string | null) {
  const [link, setLink] = useState<SteamLink | null | undefined>(undefined);
  const [version, setVersion] = useState(0);
  useEffect(() => onSteamChange(() => setVersion((v) => v + 1)), []);
  useEffect(() => {
    if (!userId) return;
    let live = true;
    loadSteamLink(userId).then((l) => { if (live) setLink(l); }).catch(() => {});
    return () => { live = false; };
  }, [userId, version]);
  return link;
}

/**
 * Syncs Steam playtime quietly when the app opens or comes back to the
 * foreground, if the last sync is a few hours old. Renders nothing.
 */
export function SteamAutoSync() {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const running = useRef(false);

  useEffect(() => {
    if (!userId) return;
    async function maybeSync() {
      if (running.current || document.visibilityState !== "visible" || !navigator.onLine) return;
      running.current = true;
      try {
        const link = await loadSteamLink(userId!);
        if (!link || link.last_status === "private") return;
        if (link.last_synced_at && Date.now() - Date.parse(link.last_synced_at) < AUTO_SYNC_AFTER_MS) return;
        const { summary } = await syncSteam();
        if (summary) toast("success", summary);
      } catch {
        // Quiet: the next open tries again, and the sheet shows the status.
      } finally {
        running.current = false;
      }
    }
    const t = setTimeout(maybeSync, 2500);
    document.addEventListener("visibilitychange", maybeSync);
    return () => { clearTimeout(t); document.removeEventListener("visibilitychange", maybeSync); };
  }, [userId]);
  return null;
}

const PAUSE_OPTIONS = [
  { value: "off", label: "Off" },
  { value: "14", label: "2 weeks" },
  { value: "30", label: "1 month" },
] as const;

/** How long a Steam game can sit unplayed in Playing before it moves to Paused. */
function PauseSetting({ userId, value, disabled }: { userId: string; value: 14 | 30 | null; disabled: boolean }) {
  const [saving, setSaving] = useState(false);
  // Shown while it saves and until the saved value arrives.
  const [picked, setPicked] = useState<{ days: 14 | 30 | null } | null>(null);
  const [lastValue, setLastValue] = useState(value);
  if (value !== lastValue) {
    setLastValue(value);
    setPicked(null);
  }
  const shown = picked ? picked.days : value;
  async function choose(days: 14 | 30 | null) {
    if (days === shown || saving) return;
    setPicked({ days });
    setSaving(true);
    const { error } = await setPauseAfter(userId, days);
    setSaving(false);
    if (error) {
      setPicked(null);
      toast("error", error);
    }
  }
  return (
    <ListGroup
      heading="Pause games I stop playing"
      footnote={
        <>
          A Steam game in Playing that you haven&rsquo;t played, or changed in Backlog, for this long moves to Paused.
        </>
      }
    >
      <fieldset disabled={disabled || saving} className="p-3 disabled:opacity-60">
        <Segmented
          label="Pause games I stop playing"
          options={PAUSE_OPTIONS}
          value={shown === null ? "off" : shown === 14 ? "14" : "30"}
          onChange={(v) => choose(v === "off" ? null : v === "14" ? 14 : 30)}
        />
      </fieldset>
    </ListGroup>
  );
}

type ImportPlan = ReturnType<typeof planSteamImport>;

/**
 * Bring owned Steam games into the library, with their hours: played in the
 * last month → Playing, played before → Paused, never played → Backlog.
 */
function SteamImport({ userId, disabled }: { userId: string; disabled: boolean }) {
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function check() {
    setBusy(true);
    setError(null);
    try { setPlan(await loadSteamImport(userId)); }
    catch { setError("Couldn't read your Steam library. Try again."); }
    setBusy(false);
  }
  async function run(games: ImportPlan) {
    setBusy(true);
    setError(null);
    const { added, error } = await importSteamGames(userId, games);
    setBusy(false);
    if (error) setError(error);
    else { toast("success", `Added ${added} ${added === 1 ? "game" : "games"} from Steam.`); setPlan(null); }
  }

  const problem = error && <p role="alert" className="form-foot text-danger">{error}</p>;
  if (!plan) {
    return (
      <div role="group" aria-label="Import your Steam library">
        <ListGroup heading="Import your Steam library">
          <p className="type-body px-4 py-3 text-body">Add the games you own that aren&rsquo;t in Backlog yet, with your hours.</p>
          <button type="button" onClick={check} disabled={busy || disabled} className="form-action justify-center">
            {busy ? "Checking…" : "See What’s New"}
          </button>
        </ListGroup>
        {problem}
      </div>
    );
  }

  const played = plan.filter((g) => g.status !== "backlog");
  const playing = plan.filter((g) => g.status === "in_progress").length;
  const paused = played.length - playing;
  const unplayed = plan.length - played.length;
  return (
    <div role="group" aria-label="Import your Steam library">
      <ListGroup heading="Import your Steam library">
        {plan.length === 0 ? (
          <p className="type-body px-4 py-3 text-body">Every game you own on Steam is already in Backlog.</p>
        ) : (
          <p className="type-body px-4 py-3 text-body">
            {plan.length} {plan.length === 1 ? "game isn’t" : "games aren’t"} in Backlog yet: {playing} played this month (to Playing),{" "}
            {paused} played before (to Paused), {unplayed} never played (to Backlog).
          </p>
        )}
        {played.length > 0 && (
          <button type="button" onClick={() => run(played)} disabled={busy || disabled} className="form-action justify-center">
            {busy ? "Adding…" : `Add Played Games (${played.length})`}
          </button>
        )}
        {plan.length > 0 && (
          <button type="button" onClick={() => run(plan)} disabled={busy || disabled} className="form-action justify-center">
            {busy && !played.length ? "Adding…" : `Add All (${plan.length})`}
          </button>
        )}
      </ListGroup>
      {problem}
    </div>
  );
}

/** Link a Steam profile, see when it last synced, sync now, or unlink. */
export function SteamSheet() {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const confirm = useConfirm();
  const [open, setOpen] = useState(false);
  const link = useSteamLink(open ? userId : null);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState<null | "link" | "sync" | "unlink">(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => onSteamOpen(() => { setError(null); setOpen(true); }), []);

  async function submitLink(e: React.FormEvent) {
    e.preventDefault();
    if (!input.trim() || busy) return;
    setBusy("link");
    setError(null);
    const { error, summary } = await linkSteam(input).catch(() => ({ error: "Couldn't reach the server. Try again.", summary: null }));
    setBusy(null);
    if (error) setError(error);
    else {
      setInput("");
      const rest = summary?.replace(/^Steam: /, "");
      toast("success", rest
        ? `Steam linked. ${rest[0].toUpperCase()}${rest.slice(1)}.`
        : "Steam linked. Your hours now match Steam.");
    }
  }

  async function syncNow() {
    setBusy("sync");
    setError(null);
    const { summary, status } = await syncSteam().catch(() => ({ summary: null, status: "failed" as const }));
    setBusy(null);
    if (status === "private") setError("Your Steam game details are private, so Steam isn't sharing playtime.");
    else if (status === "failed") setError("Steam didn't answer. Try again in a minute.");
    else toast("success", summary ?? (status === "recent" ? "Synced a moment ago." : "Up to date. Nothing new played."));
  }

  async function unlink() {
    if (!userId) return;
    const ok = await confirm({
      title: "Unlink Steam?",
      message: "Playtime stops syncing. Diary entries already logged stay.",
      confirmLabel: "Unlink",
      danger: true,
    });
    if (!ok) return;
    setBusy("unlink");
    const { error } = await unlinkSteam(userId);
    setBusy(null);
    if (error) setError(error);
    else toast("success", "Steam unlinked.");
  }

  return (
    <Modal open={open} onClose={() => { if (!busy) setOpen(false); }} sheet>
      <SheetBar title="Steam" onClose={() => setOpen(false)} closeDisabled={!!busy} closeLabel="Close Steam" />
      <div className="space-y-6 px-4 pb-8 pt-1 lg:px-6">
        <p className="form-foot mt-0">Log what you play on Steam automatically.</p>

        {link === undefined ? (
          <p role="status" className="type-secondary px-4">Loading…</p>
        ) : link ? (
          <>
            <ListGroup>
              <div className="list-row py-3">
                {link.avatar_url ? (
                  <Image src={link.avatar_url} alt="" width={44} height={44} className="h-11 w-11 rounded-seg" />
                ) : (
                  <span className="h-11 w-11 rounded-seg bg-fill" aria-hidden />
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{link.persona_name ?? "Steam profile"}</span>
                  <span className="type-secondary block">
                    {link.last_status === "private"
                      ? "Game details are private"
                      : link.last_status === "failed"
                        ? `Last sync failed · ${ago(link.last_synced_at)}`
                        : `Synced ${ago(link.last_synced_at)}`}
                  </span>
                </span>
              </div>
            </ListGroup>
            {link.last_status === "private" && (
              <Notice>
                In Steam, open Edit Profile → Privacy Settings and set &ldquo;Game details&rdquo; to Public, then sync again.
              </Notice>
            )}
            <ul className="type-footnote list-disc space-y-1.5 pl-8 pr-4">
              <li>Each time you open Backlog (every few hours at most), new playtime goes in your diary as a session.</li>
              <li>Hours played on your games match your Steam totals, including games you added from elsewhere (matched by name).</li>
              <li>A game you start (or come back to after a pause) moves to Playing.</li>
              <li>Games you play that aren&rsquo;t in your library show up on Up Next to add.</li>
            </ul>
            {userId && <PauseSetting userId={userId} value={link.pause_after_days} disabled={!!busy} />}
            {userId && link.last_status !== "private" && <SteamImport userId={userId} disabled={!!busy} />}
            <div>
              {error && <p role="alert" className="form-foot mb-3 text-danger">{error}</p>}
              <button type="button" onClick={syncNow} disabled={!!busy} className="btn btn-prominent btn-large w-full">
                {busy === "sync" ? "Syncing…" : "Sync Now"}
              </button>
            </div>
            <ListGroup>
              <button type="button" onClick={unlink} disabled={!!busy} className="form-action btn-destructive justify-center">
                Unlink Steam
              </button>
            </ListGroup>
          </>
        ) : (
          <form onSubmit={submitLink}>
            <ListGroup
              heading={<label htmlFor="steam-profile">Your Steam profile</label>}
              footnote={
                <>
                  Your profile&rsquo;s &ldquo;Game details&rdquo; must be Public in Steam&rsquo;s privacy settings. Linking sets
                  your games&rsquo; hours to your Steam totals and logs your last two weeks of play (the only history Steam
                  shares); play after that is logged as it happens.
                </>
              }
            >
              <div className="form-row" data-text="">
                <input
                  id="steam-profile"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Profile URL, custom name, or Steam ID"
                  autoComplete="off"
                  autoCapitalize="none"
                  className="form-value"
                />
              </div>
            </ListGroup>
            {error && <p role="alert" className="form-foot text-danger">{error}</p>}
            <button type="submit" disabled={!!busy || !input.trim()} className="btn btn-prominent btn-large mt-6 w-full">
              {busy === "link" ? "Linking…" : "Link Steam"}
            </button>
          </form>
        )}
      </div>
    </Modal>
  );
}

/** Up Next card: Steam games played lately that aren't in the library. */
export function SteamSuggestions({ userId }: { userId: string }) {
  const [rows, setRows] = useState<PlaytimeRow[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const load = useCallback(() => {
    loadSteamSuggestions(userId).then(setRows).catch(() => {});
  }, [userId]);
  useEffect(() => {
    load();
    return onSteamChange(load);
  }, [load]);
  if (!rows.length) return null;

  async function add(game: PlaytimeRow) {
    setBusy(game.appid);
    const { error } = await addSteamGame(userId, game);
    setBusy(null);
    if (error) toast("error", error);
    else toast("success", `${game.name} added to Playing.`);
  }
  async function hide(game: PlaytimeRow) {
    setBusy(game.appid);
    const { error } = await dismissSteamGame(userId, game.appid);
    setBusy(null);
    if (error) toast("error", error);
  }

  return (
    <section aria-labelledby="steam-heading" className="mt-7 lg:mt-9">
      <SectionHeading
        id="steam-heading"
        className="mb-1"
        trailing={<button type="button" onClick={openSteam} className="btn-plain">Steam settings</button>}
      >
        Playing on Steam
      </SectionHeading>
      <p className="type-secondary mb-3">Played lately, not in your library yet.</p>
      <ul className="list-group">
        {rows.slice(0, 5).map((game) => (
          <li key={game.appid} className="list-row list-row-poster">
            <span className="relative h-15 w-10 shrink-0 overflow-hidden rounded-thumb shadow-poster">
              <CoverImage src={steamCover(game.appid)} title={game.name} sizes="40px" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="line-clamp-2 font-semibold">{game.name}</p>
              <p className="type-secondary">{formatMinutes(game.minutes)} played</p>
            </div>
            <button
              type="button"
              onClick={() => hide(game)}
              disabled={busy === game.appid}
              aria-label={`Hide ${game.name}`}
              className="btn-plain px-1.5 text-muted hover:text-ink active:text-ink"
            >
              Hide
            </button>
            <button
              type="button"
              onClick={() => add(game)}
              disabled={busy === game.appid}
              aria-label={`Add ${game.name}`}
              className={ROW_BUTTON}
            >
              Add
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
