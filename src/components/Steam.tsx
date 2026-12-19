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
import { XIcon } from "./icons";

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

const PAUSE_OPTIONS: { value: 14 | 30 | null; label: string }[] = [
  { value: null, label: "Off" },
  { value: 14, label: "2 weeks" },
  { value: 30, label: "1 month" },
];

/** How long a Steam game can sit unplayed in Playing before it moves to Paused. */
function PauseSetting({ userId, value, disabled }: { userId: string; value: 14 | 30 | null; disabled: boolean }) {
  const [saving, setSaving] = useState(false);
  async function choose(days: 14 | 30 | null) {
    if (days === value || saving) return;
    setSaving(true);
    const { error } = await setPauseAfter(userId, days);
    setSaving(false);
    if (error) toast("error", error);
  }
  return (
    <div className="mt-5 rounded-xl bg-ivory p-4">
      <p id="pause-label" className="text-subhead font-semibold text-ink">Pause games I stop playing</p>
      <p className="mt-1 text-footnote text-muted">
        A Steam game in Playing that you haven&rsquo;t played, or changed in Backlog, for this long moves to Paused.
      </p>
      <div role="radiogroup" aria-labelledby="pause-label" className="mt-3 inline-flex rounded-full bg-surface p-1">
        {PAUSE_OPTIONS.map((o) => (
          <button
            key={o.label}
            type="button"
            role="radio"
            aria-checked={value === o.value}
            onClick={() => choose(o.value)}
            disabled={disabled || saving}
            className={`min-h-9 rounded-full px-4 text-footnote font-medium transition-colors disabled:opacity-60 ${
              value === o.value ? "bg-ink text-paper" : "text-body hover:bg-line"
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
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

  if (!plan) {
    return (
      <div className="mt-5 rounded-xl bg-ivory p-4">
        <p className="text-subhead font-semibold text-ink">Import your Steam library</p>
        <p className="mt-1 text-footnote text-muted">Add the games you own that aren&rsquo;t in Backlog yet, with your hours.</p>
        {error && <p role="alert" className="mt-2 text-footnote text-danger">{error}</p>}
        <button
          type="button"
          onClick={check}
          disabled={busy || disabled}
          className="mt-3 min-h-11 rounded-full bg-surface px-4 text-subhead font-medium text-accent hover:bg-line disabled:opacity-50"
        >
          {busy ? "Checking…" : "See What’s New"}
        </button>
      </div>
    );
  }

  const played = plan.filter((g) => g.status !== "backlog");
  const playing = plan.filter((g) => g.status === "in_progress").length;
  const paused = played.length - playing;
  const unplayed = plan.length - played.length;
  return (
    <div className="mt-5 rounded-xl bg-ivory p-4" role="group" aria-label="Import your Steam library">
      <p className="text-subhead font-semibold text-ink">Import your Steam library</p>
      {plan.length === 0 ? (
        <p className="mt-1 text-footnote text-muted">Every game you own on Steam is already in Backlog.</p>
      ) : (
        <>
          <p className="mt-1 text-footnote text-body">
            {plan.length} {plan.length === 1 ? "game isn’t" : "games aren’t"} in Backlog yet: {playing} played this month (to Playing),{" "}
            {paused} played before (to Paused), {unplayed} never played (to Backlog).
          </p>
          {error && <p role="alert" className="mt-2 text-footnote text-danger">{error}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            {played.length > 0 && (
              <button
                type="button"
                onClick={() => run(played)}
                disabled={busy || disabled}
                className="min-h-11 rounded-full bg-accent-fill px-4 text-subhead font-medium text-white hover:bg-accent-fill-hover disabled:opacity-50"
              >
                {busy ? "Adding…" : `Add Played Games (${played.length})`}
              </button>
            )}
            <button
              type="button"
              onClick={() => run(plan)}
              disabled={busy || disabled}
              className={`min-h-11 rounded-full px-4 text-subhead font-medium disabled:opacity-50 ${played.length ? "bg-surface text-accent hover:bg-line" : "bg-accent-fill text-white hover:bg-accent-fill-hover"}`}
            >
              {busy && !played.length ? "Adding…" : `Add All (${plan.length})`}
            </button>
          </div>
        </>
      )}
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
      <div className="px-5 py-6 sm:px-7">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl font-bold text-ink">Steam</h2>
            <p className="mt-1 text-subhead text-muted">Log what you play on Steam automatically.</p>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            disabled={!!busy}
            aria-label="Close Steam"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-ivory disabled:opacity-50"
          >
            <XIcon className="h-5 w-5" />
          </button>
        </div>

        {link === undefined ? (
          <p role="status" className="mt-6 text-subhead text-muted">Loading…</p>
        ) : link ? (
          <>
            <div className="mt-5 flex items-center gap-3 rounded-xl bg-ivory p-4">
              {link.avatar_url ? (
                <Image src={link.avatar_url} alt="" width={48} height={48} className="h-12 w-12 rounded-lg" />
              ) : (
                <span className="h-12 w-12 rounded-lg bg-line" aria-hidden />
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-subhead font-semibold text-ink">{link.persona_name ?? "Steam profile"}</p>
                <p className="text-footnote text-muted">
                  {link.last_status === "private"
                    ? "Game details are private"
                    : link.last_status === "failed"
                      ? `Last sync failed · ${ago(link.last_synced_at)}`
                      : `Synced ${ago(link.last_synced_at)}`}
                </p>
              </div>
            </div>
            <ul className="mt-4 space-y-1.5 text-footnote text-body">
              <li>• Each time you open Backlog (every few hours at most), new playtime goes in your diary as a session.</li>
              <li>• Hours played on your games match your Steam totals, including games you added from elsewhere (matched by name).</li>
              <li>• A game you start (or come back to after a pause) moves to Playing.</li>
              <li>• Games you play that aren&rsquo;t in your library show up on Up Next to add.</li>
            </ul>
            {link.last_status === "private" && (
              <p className="mt-3 rounded-lg bg-accent-soft px-3 py-2 text-footnote text-ink">
                In Steam, open Edit Profile → Privacy Settings and set &ldquo;Game details&rdquo; to Public, then sync again.
              </p>
            )}
            {userId && <PauseSetting userId={userId} value={link.pause_after_days} disabled={!!busy} />}
            {userId && link.last_status !== "private" && <SteamImport userId={userId} disabled={!!busy} />}
            {error && <p role="alert" className="mt-3 text-footnote text-danger">{error}</p>}
            <button
              type="button"
              onClick={syncNow}
              disabled={!!busy}
              className="mt-5 min-h-12 w-full rounded-xl bg-accent-fill text-subhead font-semibold text-white transition-colors hover:bg-accent-fill-hover disabled:opacity-50"
            >
              {busy === "sync" ? "Syncing…" : "Sync Now"}
            </button>
            <button
              type="button"
              onClick={unlink}
              disabled={!!busy}
              className="mt-2 min-h-12 w-full rounded-xl text-subhead font-medium text-danger hover:bg-ivory disabled:opacity-50"
            >
              Unlink Steam
            </button>
          </>
        ) : (
          <form onSubmit={submitLink}>
            <label className="mt-5 block">
              <span className="text-subhead text-ink">Your Steam profile</span>
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Profile URL, custom name, or Steam ID"
                autoComplete="off"
                className="mt-2 block min-h-12 w-full rounded-xl bg-ivory px-4 text-subhead text-ink outline-none placeholder:text-muted focus-visible:ring-2 focus-visible:ring-accent/30"
              />
            </label>
            <p className="mt-3 text-footnote text-muted">
              Your profile&rsquo;s &ldquo;Game details&rdquo; must be Public in Steam&rsquo;s privacy settings. Linking sets
              your games&rsquo; hours to your Steam totals and logs your last two weeks of play (the only history Steam
              shares); play after that is logged as it happens.
            </p>
            {error && <p role="alert" className="mt-3 text-footnote text-danger">{error}</p>}
            <button
              type="submit"
              disabled={!!busy || !input.trim()}
              className="mt-5 min-h-12 w-full rounded-xl bg-accent-fill text-subhead font-semibold text-white transition-colors hover:bg-accent-fill-hover disabled:opacity-50"
            >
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
    <section aria-labelledby="steam-heading" className="mt-8 rounded-2xl bg-surface p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 id="steam-heading" className="font-display text-xl font-bold text-ink">Playing on Steam</h2>
        <button type="button" onClick={openSteam} className="min-h-11 px-2 text-subhead text-accent hover:text-accent-hover">Steam settings</button>
      </div>
      <p className="mb-3 text-footnote text-muted">Played lately, not in your library yet.</p>
      <ul className="divide-y divide-line">
        {rows.slice(0, 5).map((game) => (
          <li key={game.appid} className="flex items-center gap-3 py-2.5">
            <div className="relative h-14 w-10 shrink-0 overflow-hidden rounded-md bg-ivory">
              <CoverImage src={steamCover(game.appid)} title={game.name} sizes="40px" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-subhead font-semibold text-ink">{game.name}</p>
              <p className="text-footnote text-muted">{formatMinutes(game.minutes)} played</p>
            </div>
            <button
              type="button"
              onClick={() => hide(game)}
              disabled={busy === game.appid}
              aria-label={`Hide ${game.name}`}
              className="min-h-11 px-2 text-subhead text-muted hover:text-ink disabled:opacity-50"
            >
              Hide
            </button>
            <button
              type="button"
              onClick={() => add(game)}
              disabled={busy === game.appid}
              aria-label={`Add ${game.name}`}
              className="min-h-11 rounded-full bg-ivory px-4 text-subhead font-medium text-accent hover:bg-line disabled:opacity-50"
            >
              Add
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
