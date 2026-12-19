"use client";

import { useRef, useState } from "react";
import type { Section } from "@/lib/sections";
import type { ImportInput } from "@/lib/backlog-store";
import { importExclusion, normalizedTitle } from "@/lib/import-cleanup";
import type { ItemStatus, MediaType, SearchResult } from "@/lib/types";
import { parseCsvRows, parseGenericCsv, type CsvTitleRow } from "@/lib/csv-import";
import type { AniListImportAnime } from "@/lib/anilist";
import type { SteamImportGame } from "@/app/api/import/steam/route";
import type { MalImportAnime } from "@/app/api/import/mal/route";
import { toast } from "@/lib/toast-bus";
import { supabase } from "@/lib/supabase";
import { Modal } from "./Modal";
import { CoverImage } from "./CoverImage";
import { CheckIcon, SpinnerIcon, UploadIcon, XIcon } from "./icons";

type PreviewRow = {
  key: string;
  title: string;
  year: number | null;
  coverUrl: string | null;
  subtitle: string;
  input: ImportInput | null;
  alreadyInLibrary: boolean;
  matched: boolean;
  /** CSV rows without a status of their own take the "Import as" choice. */
  csvDate?: string | null;
  needsStatus?: boolean;
};

type Source = "steam" | "mal" | "anilist" | "letterboxd" | "csv";

const SOURCES: Record<MediaType, Source[]> = {
  game: ["steam", "csv"],
  anime: ["mal", "anilist", "csv"],
  movie: ["letterboxd", "csv"],
  series: ["letterboxd", "csv"],
};

const SOURCE_LABEL: Record<Source, string> = {
  steam: "Steam",
  mal: "MyAnimeList",
  anilist: "AniList",
  letterboxd: "Letterboxd",
  csv: "CSV file",
};

const MAX_CSV_TITLES = 1000;

const STATUS_LABEL: Record<string, string> = {
  backlog: "Plan to watch",
  in_progress: "Watching",
  completed: "Completed",
  dropped: "Dropped",
  on_hold: "On hold",
};

function statusLabel(status: ItemStatus, mediaType: MediaType): string {
  if (mediaType !== "game") return STATUS_LABEL[status];
  return status === "backlog"
    ? "Backlog"
    : status === "in_progress"
      ? "Playing"
      : STATUS_LABEL[status];
}

export function ImportModal({
  open,
  onClose,
  section,
  existingIds,
  existingTitles = [],
  bulkAdd,
}: {
  open: boolean;
  onClose: () => void;
  section: Section;
  existingIds: Set<string>;
  existingTitles?: string[];
  bulkAdd: (
    inputs: ImportInput[],
  ) => Promise<{ added: number; skipped: number; error: string | null }>;
}) {
  const [source, setSource] = useState<Source>(SOURCES[section.mediaType][0]);
  const [steamId, setSteamId] = useState("");
  const [username, setUsername] = useState("");
  const [csvStatus, setCsvStatus] = useState<ItemStatus>("completed");
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [rows, setRows] = useState<PreviewRow[] | null>(null);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [importing, setImporting] = useState(false);
  const [excludeExtras, setExcludeExtras] = useState(true);
  const [excludeDuplicates, setExcludeDuplicates] = useState(true);
  const [steamStatus, setSteamStatus] = useState<"backlog" | "in_progress">(
    "backlog",
  );
  const fileRef = useRef<HTMLInputElement>(null);
  const csvRef = useRef<HTMLInputElement>(null);

  function reset() {
    setSteamId("");
    setUsername("");
    setCsvStatus("completed");
    setLoading(false);
    setProgress(null);
    setNotice(null);
    setRows(null);
    setChecked(new Set());
    setImporting(false);
    setExcludeExtras(true);
    setExcludeDuplicates(true);
    setSteamStatus("backlog");
  }

  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      reset();
      setSource(SOURCES[section.mediaType][0]);
    }
  }

  function finishFetch(built: PreviewRow[], emptyMessage: string) {
    setLoading(false);
    setProgress(null);
    const seen = new Set<string>();
    const deduped = built.filter((r) => {
      if (seen.has(r.key)) return false;
      seen.add(r.key);
      return true;
    });
    if (deduped.length === 0) {
      setNotice(emptyMessage);
      return;
    }
    setRows(deduped);
    setChecked(
      new Set(
        deduped
          .filter((r) => r.matched && !r.alreadyInLibrary)
          .map((r) => r.key),
      ),
    );
  }

  async function fetchSteam() {
    const id = steamId.trim();
    if (!id) return;
    setLoading(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/import/steam?id=${encodeURIComponent(id)}`);
      const data = await res.json();
      if (!res.ok) {
        setNotice(
          data.message ?? "Couldn't fetch that Steam library — try again.",
        );
        setLoading(false);
        return;
      }
      const games: SteamImportGame[] = data.results;
      const built: PreviewRow[] = games.map((g) => {
        const hours = g.hoursPlayed;
        const input: ImportInput = {
          mediaType: "game",
          externalId: g.appid,
          title: g.name,
          coverUrl: g.coverUrl,
          releaseYear: null,
          genres: [],
          meta: {},
          status: hours && hours > 0 ? "in_progress" : "backlog",
          hoursPlayed: hours,
        };
        return {
          key: g.appid,
          title: g.name,
          year: null,
          coverUrl: g.coverUrl,
          subtitle: hours
            ? `${hours} hr${hours === 1 ? "" : "s"} played`
            : "Not played yet",
          input,
          alreadyInLibrary: existingIds.has(g.appid),
          matched: true,
        };
      });
      finishFetch(built, "No games found on that profile.");
    } catch {
      setNotice("Couldn't fetch that Steam library — try again.");
      setLoading(false);
    }
  }

  async function fetchMal() {
    const name = username.trim();
    if (!name) return;
    setLoading(true);
    setNotice(null);
    try {
      const res = await fetch(
        `/api/import/mal?username=${encodeURIComponent(name)}`,
      );
      const data = await res.json();
      if (!res.ok) {
        setNotice(
          data.message ?? "Couldn't fetch that MyAnimeList — try again.",
        );
        setLoading(false);
        return;
      }
      const list: MalImportAnime[] = data.results;
      const built: PreviewRow[] = list.map((a) => {
        const input: ImportInput = {
          mediaType: "anime",
          externalId: a.malId,
          title: a.title,
          coverUrl: a.coverUrl,
          releaseYear: null,
          genres: [],
          meta: { episodes: a.episodes },
          status: a.status,
          progress: a.watchedEpisodes,
          rating: a.score != null ? a.score / 2 : null,
        };
        return {
          key: a.malId,
          title: a.title,
          year: null,
          coverUrl: a.coverUrl,
          subtitle: `${STATUS_LABEL[a.status]} · ${a.watchedEpisodes}${a.episodes ? `/${a.episodes}` : ""} episodes`,
          input,
          alreadyInLibrary: existingIds.has(a.malId),
          matched: true,
        };
      });
      finishFetch(
        built,
        "No anime found for that username — make sure the list is public.",
      );
    } catch {
      setNotice("Couldn't fetch that MyAnimeList — try again.");
      setLoading(false);
    }
  }

  async function fetchAniList() {
    const name = username.trim();
    if (!name) return;
    setLoading(true);
    setNotice(null);
    try {
      const res = await fetch(
        `/api/import/anilist?username=${encodeURIComponent(name)}`,
      );
      const data = await res.json();
      if (!res.ok) {
        setNotice(data.message ?? "Couldn't fetch that AniList — try again.");
        setLoading(false);
        return;
      }
      const list: AniListImportAnime[] = data.results;
      const built: PreviewRow[] = list.map((a) => {
        const input: ImportInput | null = a.externalId
          ? {
              mediaType: "anime",
              externalId: a.externalId,
              title: a.title,
              coverUrl: a.coverUrl,
              releaseYear: a.year,
              genres: [],
              meta: { episodes: a.episodes },
              status: a.status,
              progress: a.progress,
              rating: a.rating,
              startedAt: a.startedAt,
              completedAt: a.status === "completed" ? a.completedAt : null,
            }
          : null;
        return {
          key: a.externalId ?? `anilist:${a.anilistId}`,
          title: a.title,
          year: a.year,
          coverUrl: a.coverUrl,
          subtitle: `${STATUS_LABEL[a.status]} · ${a.progress}${a.episodes ? `/${a.episodes}` : ""} episodes${a.rating ? ` · ${a.rating}★` : ""}`,
          input,
          alreadyInLibrary: a.externalId ? existingIds.has(a.externalId) : false,
          matched: input != null,
        };
      });
      finishFetch(
        built,
        "No anime found for that username — make sure the list is public.",
      );
    } catch {
      setNotice("Couldn't fetch that AniList — try again.");
      setLoading(false);
    }
  }

  /** External ids already in the user's library for another media type. */
  async function loadOtherTypeIds(mediaType: MediaType): Promise<Set<string>> {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return new Set();
    const { data } = await supabase
      .from("items")
      .select("external_id")
      .eq("user_id", user.id)
      .eq("media_type", mediaType);
    return new Set((data ?? []).map((r) => r.external_id as string));
  }

  async function handleCsvFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const parsed = parseGenericCsv(await file.text());
    if (!parsed || parsed.titles.length === 0) {
      setNotice(
        "Couldn't find a title column in that file. The first row needs a header such as Title, Name, Game Name or tv_show_name.",
      );
      return;
    }
    const titles = parsed.titles.slice(0, MAX_CSV_TITLES);
    setLoading(true);
    setNotice(null);
    setProgress({ done: 0, total: titles.length });

    const own = section.mediaType;
    const film = own === "movie" || own === "series";
    const other: MediaType = own === "movie" ? "series" : "movie";
    const otherIds = film ? await loadOtherTypeIds(other) : new Set<string>();

    const results: PreviewRow[] = [];
    let idx = 0;
    let done = 0;
    async function worker() {
      while (idx < titles.length) {
        const i = idx++;
        const row = titles[i];
        // A type column (Trakt) is trusted; otherwise films and series try
        // the section's own type first, like Letterboxd.
        const order: MediaType[] = !film
          ? [own]
          : row.kind
            ? [row.kind]
            : [own, other];
        let match: { result: SearchResult; mediaType: MediaType } | null = null;
        for (const type of order) {
          const result = await searchAndMatch(type, row.title, row.year);
          if (result) {
            match = { result, mediaType: type };
            break;
          }
        }
        results.push(csvPreviewRow(row, i, match, own, otherIds));
        done += 1;
        setProgress({ done, total: titles.length });
      }
    }
    await Promise.all(
      Array.from({ length: Math.min(5, titles.length) }, worker),
    );
    if (parsed.titles.length > MAX_CSV_TITLES)
      toast(
        "info",
        `Only the first ${MAX_CSV_TITLES} of ${parsed.titles.length} titles were read. Import the rest from a smaller file.`,
      );
    finishFetch(results, "No titles found in that file.");
  }

  function csvPreviewRow(
    row: CsvTitleRow,
    i: number,
    match: { result: SearchResult; mediaType: MediaType } | null,
    own: MediaType,
    otherIds: Set<string>,
  ): PreviewRow {
    if (!match)
      return {
        key: `unmatched:${i}:${row.title}`,
        title: row.title,
        year: row.year,
        coverUrl: null,
        subtitle: "No match found",
        input: null,
        alreadyInLibrary: false,
        matched: false,
      };
    const { result, mediaType } = match;
    const status = row.status ?? "completed";
    const input: ImportInput = {
      mediaType,
      externalId: result.externalId,
      title: result.title,
      coverUrl: result.coverUrl,
      releaseYear: result.year,
      genres: result.genres,
      meta: result.meta,
      status,
      startedAt: status === "backlog" ? null : row.date,
      completedAt: status === "completed" ? row.date : null,
      rating: row.rating,
      review: row.review,
    };
    const parts = [
      mediaType !== own ? (mediaType === "series" ? "Series" : "Film") : null,
      row.status ? statusLabel(row.status, mediaType) : null,
      row.date ? row.date : null,
      row.rows > 1 && mediaType === "series" ? `${row.rows} episodes logged` : null,
      row.rating ? `${row.rating}★` : null,
      row.review ? "has review" : null,
    ].filter(Boolean);
    return {
      key: `${mediaType}:${result.externalId}`,
      title: result.title,
      year: result.year,
      coverUrl: result.coverUrl,
      subtitle: parts.join(" · ") || "From your file",
      input,
      alreadyInLibrary:
        mediaType === own
          ? existingIds.has(result.externalId)
          : otherIds.has(result.externalId),
      matched: true,
      csvDate: row.date,
      needsStatus: row.status == null,
    };
  }

  async function handleLetterboxdFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const text = await file.text();
    const parsed = parseLetterboxdCsv(text);
    if (parsed.length === 0) {
      setNotice(
        "Couldn't find any titles in that file — make sure it's a Letterboxd watched.csv, diary.csv, or reviews.csv export.",
      );
      return;
    }
    setLoading(true);
    setNotice(null);
    setProgress({ done: 0, total: parsed.length });

    // The Movies section matches films first; the Series section matches series
    // first (K-dramas and TV are logged on Letterboxd too). Either way, the odd
    // entry of the other type is routed to the other library.
    const primaryType: "movie" | "series" =
      section.mediaType === "series" ? "series" : "movie";
    const fallbackType: "movie" | "series" =
      primaryType === "movie" ? "series" : "movie";

    // existingIds (from props) only covers this section's own media type — a row
    // that resolves to the other type needs its own duplicate check.
    const existingFallbackIds = await loadOtherTypeIds(fallbackType);

    const results: PreviewRow[] = [];
    let idx = 0;
    const CONCURRENCY = 5;
    async function worker() {
      while (idx < parsed.length) {
        const i = idx++;
        const row = parsed[i];
        const match = await matchLetterboxdRow(
          row.title,
          row.year,
          primaryType,
          fallbackType,
        );
        if (match) {
          const { result, mediaType } = match;
          const input: ImportInput = {
            mediaType,
            externalId: result.externalId,
            title: result.title,
            coverUrl: result.coverUrl,
            releaseYear: result.year,
            genres: result.genres,
            meta: result.meta,
            status: "completed",
            startedAt: row.watchedDate,
            completedAt: row.watchedDate,
            rating: row.rating,
            review: row.review,
          };
          const alreadyInLibrary =
            mediaType === primaryType
              ? existingIds.has(result.externalId)
              : existingFallbackIds.has(result.externalId);
          // Flag the odd entry that lands in the other library.
          const otherTypePrefix =
            mediaType !== primaryType
              ? mediaType === "series"
                ? "Series · "
                : "Film · "
              : "";
          results.push({
            key: `${mediaType}:${result.externalId}`,
            title: result.title,
            year: result.year,
            coverUrl: result.coverUrl,
            subtitle:
              otherTypePrefix +
              (row.watchedDate ? `Watched ${row.watchedDate}` : "Watched") +
              (row.review ? " · has review" : ""),
            input,
            alreadyInLibrary,
            matched: true,
          });
        } else {
          results.push({
            key: `unmatched:${i}:${row.title}`,
            title: row.title,
            year: row.year,
            coverUrl: null,
            subtitle: "No match found",
            input: null,
            alreadyInLibrary: false,
            matched: false,
          });
        }
        setProgress({ done: i + 1, total: parsed.length });
      }
    }
    await Promise.all(
      Array.from({ length: Math.min(CONCURRENCY, parsed.length) }, worker),
    );
    finishFetch(results, "No titles found in that file.");
  }

  function toggle(key: string) {
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  const titleKeys = new Set(existingTitles.map(normalizedTitle));
  const seenTitles = new Set<string>();
  const duplicateKeys = new Set<string>();
  for (const row of rows ?? []) {
    const title = normalizedTitle(row.title);
    if (title && (titleKeys.has(title) || seenTitles.has(title)))
      duplicateKeys.add(row.key);
    seenTitles.add(title);
  }
  const selectableRows =
    rows?.filter(
      (r) =>
        r.matched &&
        !r.alreadyInLibrary &&
        !(
          source === "steam" &&
          excludeExtras &&
          importExclusion(r.title)
        ) &&
        !(excludeDuplicates && duplicateKeys.has(r.key)),
    ) ?? [];
  const eligibleKeys = new Set(selectableRows.map((r) => r.key));
  const selectedCount = selectableRows.filter((r) => checked.has(r.key)).length;
  const allSelected =
    selectableRows.length > 0 &&
    selectableRows.every((r) => checked.has(r.key));

  function toggleAll() {
    setChecked(
      allSelected ? new Set() : new Set(selectableRows.map((r) => r.key)),
    );
  }

  async function handleImport() {
    if (!rows) return;
    const inputs = selectableRows
      .filter((r) => checked.has(r.key) && r.input)
      .map((r): ImportInput => {
        const input = r.input as ImportInput;
        if (source === "steam") return { ...input, status: steamStatus };
        if (!r.needsStatus) return input;
        return {
          ...input,
          status: csvStatus,
          startedAt: csvStatus === "backlog" ? null : (r.csvDate ?? null),
          completedAt: csvStatus === "completed" ? (r.csvDate ?? null) : null,
        };
      });
    if (inputs.length === 0) return;
    setImporting(true);
    try {
      const result = await bulkAdd(inputs);
      if (result.error) {
        toast(
          "error",
          `${result.added ? `${result.added} imported. ` : ""}${result.error} You can retry the remaining titles.`,
        );
        return;
      }
      toast(
        "success",
        `Imported ${result.added} title${result.added === 1 ? "" : "s"}.`,
      );
      onClose();
    } catch {
      toast(
        "error",
        "Couldn't finish the import. Check your connection and try again.",
      );
    } finally {
      setImporting(false);
    }
  }

  const sourceLabel = source === "csv" ? "a CSV file" : SOURCE_LABEL[source];
  const sources = SOURCES[section.mediaType];

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!importing) onClose();
      }}
      wide
      sheet
    >
      <div className="p-6 sm:p-7">
        <div className="flex items-start justify-between gap-3">
          <h2 className="font-display text-xl font-bold text-ink">
            Import from {sourceLabel}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={importing}
            aria-label="Close"
            className="-m-2.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-ivory hover:text-ink"
          >
            <XIcon className="h-4 w-4" />
          </button>
        </div>

        {!rows && (
          <div className="mt-4">
            {sources.length > 1 && (
              <div
                role="radiogroup"
                aria-label="Import source"
                className="mb-4 flex rounded-[10px] bg-ivory p-0.5"
              >
                {sources.map((s) => (
                  <button
                    key={s}
                    type="button"
                    role="radio"
                    aria-checked={source === s}
                    disabled={loading}
                    onClick={() => {
                      setSource(s);
                      setNotice(null);
                    }}
                    className={`min-h-9 flex-1 rounded-lg px-2 text-footnote ${
                      source === s
                        ? "bg-surface font-semibold text-ink shadow-[0_1px_3px_rgba(0,0,0,0.12),0_0_0_0.5px_rgba(0,0,0,0.04)]"
                        : "font-medium text-muted hover:text-ink"
                    }`}
                  >
                    {s === "csv" ? "Other (CSV)" : SOURCE_LABEL[s]}
                  </button>
                ))}
              </div>
            )}

            {source === "steam" && (
              <div className="flex gap-2">
                <input
                  autoFocus
                  value={steamId}
                  onChange={(e) => setSteamId(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && fetchSteam()}
                  placeholder="Steam ID, vanity name, or profile URL"
                  aria-label="Steam ID, vanity name, or profile URL"
                  className="w-full rounded-[10px] border border-transparent bg-ivory px-3.5 py-2.5 text-subhead text-ink placeholder:text-muted transition-colors focus:border-accent/40"
                />
                <button
                  type="button"
                  onClick={fetchSteam}
                  disabled={loading || !steamId.trim()}
                  className="shrink-0 rounded-xl bg-accent-fill px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-accent-fill-hover disabled:opacity-50"
                >
                  {loading ? (
                    <SpinnerIcon className="h-4 w-4 animate-spin" />
                  ) : (
                    "Fetch"
                  )}
                </button>
              </div>
            )}

            {(source === "mal" || source === "anilist") && (
              <div className="flex gap-2">
                <input
                  autoFocus
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  onKeyDown={(e) =>
                    e.key === "Enter" &&
                    (source === "mal" ? fetchMal() : fetchAniList())
                  }
                  placeholder={`${SOURCE_LABEL[source]} username`}
                  aria-label={`${SOURCE_LABEL[source]} username`}
                  className="w-full rounded-[10px] border border-transparent bg-ivory px-3.5 py-2.5 text-subhead text-ink placeholder:text-muted transition-colors focus:border-accent/40"
                />
                <button
                  type="button"
                  onClick={source === "mal" ? fetchMal : fetchAniList}
                  disabled={loading || !username.trim()}
                  className="shrink-0 rounded-xl bg-accent-fill px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-accent-fill-hover disabled:opacity-50"
                >
                  {loading ? (
                    <SpinnerIcon className="h-4 w-4 animate-spin" />
                  ) : (
                    "Fetch"
                  )}
                </button>
              </div>
            )}

            {source === "letterboxd" && (
              <div>
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  disabled={loading}
                  className="flex items-center gap-1.5 rounded-xl border border-line px-4 py-2.5 text-sm font-medium text-ink transition-colors hover:border-line-strong hover:bg-ivory disabled:opacity-50"
                >
                  {loading ? (
                    <SpinnerIcon className="h-4 w-4 animate-spin" />
                  ) : (
                    <UploadIcon className="h-4 w-4" />
                  )}
                  Choose Letterboxd export…
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".csv,text/csv"
                  className="hidden"
                  onChange={handleLetterboxdFile}
                />
                <p className="mt-2.5 text-xs leading-relaxed text-muted">
                  Export your data from Letterboxd (Settings → Import & Export)
                  and upload <code>watched.csv</code>, <code>diary.csv</code>,
                  or <code>reviews.csv</code> — use <code>reviews.csv</code> to
                  bring your written reviews along too.
                  {section.mediaType === "series"
                    ? " Entries are matched as series first; any that are actually films go to your Movies library."
                    : " Entries that are actually series (K-dramas, TV) go to your Series library."}
                </p>
              </div>
            )}

            {source === "csv" && (
              <div>
                <button
                  type="button"
                  onClick={() => csvRef.current?.click()}
                  disabled={loading}
                  className="flex items-center gap-1.5 rounded-xl border border-line px-4 py-2.5 text-sm font-medium text-ink transition-colors hover:border-line-strong hover:bg-ivory disabled:opacity-50"
                >
                  {loading ? (
                    <SpinnerIcon className="h-4 w-4 animate-spin" />
                  ) : (
                    <UploadIcon className="h-4 w-4" />
                  )}
                  Choose CSV file…
                </button>
                <input
                  ref={csvRef}
                  type="file"
                  accept=".csv,text/csv"
                  aria-label="CSV file"
                  className="hidden"
                  onChange={handleCsvFile}
                />
                <p className="mt-2.5 text-xs leading-relaxed text-muted">
                  Works with{" "}
                  {section.mediaType === "game"
                    ? "Backloggd exports"
                    : section.mediaType === "anime"
                      ? "anime list exports"
                      : "TV Time, Trakt and IMDb CSV exports"}{" "}
                  and most spreadsheets. The first row needs a title column;
                  year, status, rating, date and review columns are picked up
                  when present. Episode-by-episode histories become one entry
                  per show.
                </p>
              </div>
            )}

            {loading && progress && (
              <p className="mt-3 text-sm text-muted">
                Matching {progress.done} of {progress.total}…
              </p>
            )}
            {notice && (
              <div className="mt-3 rounded-xl bg-accent-soft px-4 py-3 text-sm leading-relaxed text-accent-hover">
                {notice}
              </div>
            )}
          </div>
        )}

        {rows && (
          <>
            <fieldset
              disabled={importing}
              className="mt-4 space-y-3 rounded-xl border border-line bg-ivory/50 p-4 text-sm text-body"
            >
              {source === "csv" && rows.some((r) => r.needsStatus) && (
                <label className="flex flex-wrap items-center gap-3">
                  Titles without a status
                  <select
                    aria-label="Titles without a status"
                    value={csvStatus}
                    onChange={(e) => setCsvStatus(e.target.value as ItemStatus)}
                    className="rounded-lg border border-transparent bg-ivory px-3 py-2 text-ink"
                  >
                    {(
                      ["completed", "in_progress", "backlog", "on_hold", "dropped"] as const
                    ).map((s) => (
                      <option key={s} value={s}>
                        {statusLabel(s, section.mediaType)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {source === "steam" && (
                <>
                  <label className="flex cursor-pointer items-center gap-3">
                    <input
                      type="checkbox"
                      checked={excludeExtras}
                      onChange={(e) => setExcludeExtras(e.target.checked)}
                      className="h-5 w-5 accent-accent"
                    />{" "}
                    Skip playtests, demos & known utilities
                  </label>
                  <label className="flex flex-wrap items-center gap-3">
                    Import games as
                    <select
                      aria-label="Import games as"
                      value={steamStatus}
                      onChange={(e) =>
                        setSteamStatus(
                          e.target.value as "backlog" | "in_progress",
                        )
                      }
                      className="rounded-lg border border-transparent bg-ivory px-3 py-2 text-ink"
                    >
                      <option value="backlog">Backlog</option>
                      <option value="in_progress">Playing</option>
                    </select>
                  </label>
                  <p className="text-xs text-muted">
                    Playtime is preserved. Having played before doesn&apos;t
                    have to mean you&apos;re playing now.
                  </p>
                </>
              )}
              <label className="flex cursor-pointer items-center gap-3">
                <input
                  type="checkbox"
                  checked={excludeDuplicates}
                  onChange={(e) => setExcludeDuplicates(e.target.checked)}
                  className="h-5 w-5 accent-accent"
                />{" "}
                Skip possible duplicates with the same title
              </label>
              <p className="text-xs text-muted">
                Suggestions stay visible below. Uncheck an option to include
                them.
              </p>
            </fieldset>
            <div className="mt-4 flex items-center justify-between">
              <button
                type="button"
                onClick={toggleAll}
                disabled={importing}
                className="text-sm font-medium text-accent transition-colors hover:text-accent-hover"
              >
                {allSelected ? "Deselect all" : "Select all"}
              </button>
              <p className="text-xs text-muted">{selectedCount} selected</p>
            </div>

            <ul className="mt-2 max-h-[50vh] divide-y divide-line/70 overflow-y-auto">
              {rows.map((r) => {
                const disabled = !eligibleKeys.has(r.key) || importing;
                const isChecked = eligibleKeys.has(r.key) && checked.has(r.key);
                return (
                  <li
                    key={r.key}
                    className="flex items-center gap-3 px-1 py-2.5 [content-visibility:auto] [contain-intrinsic-size:0_52px]"
                  >
                    <button
                      type="button"
                      onClick={() => toggle(r.key)}
                      disabled={disabled}
                      role="checkbox"
                      aria-checked={isChecked}
                      aria-label={`Import ${r.title}`}
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                        isChecked
                          ? "border-accent bg-accent-fill text-white"
                          : "border-line"
                      } ${disabled ? "opacity-40" : ""}`}
                    >
                      {isChecked && <CheckIcon className="h-3 w-3" />}
                    </button>
                    <div className="relative h-14 w-10 shrink-0 overflow-hidden rounded-md bg-ivory">
                      <CoverImage
                        src={r.coverUrl}
                        title={r.title}
                        sizes="40px"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-ink">
                        {r.title}
                        {r.year ? ` (${r.year})` : ""}
                      </p>
                      <p className="truncate text-xs text-muted">
                        {r.alreadyInLibrary
                          ? "Already in your library"
                          : !r.matched
                            ? "No match found — add it manually instead"
                            : source === "steam" &&
                                importExclusion(r.title)
                              ? `${importExclusion(r.title)} · ${excludeExtras ? "Skipped" : r.subtitle}`
                              : duplicateKeys.has(r.key)
                                ? `Possible duplicate · ${excludeDuplicates ? "Skipped" : r.subtitle}`
                                : r.subtitle}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>

            <div className="mt-5 flex items-center justify-between gap-3 border-t border-line pt-4">
              <button
                type="button"
                onClick={reset}
                disabled={importing}
                className="text-sm font-medium text-muted transition-colors hover:text-ink"
              >
                Start over
              </button>
              <button
                type="button"
                onClick={handleImport}
                disabled={importing || selectedCount === 0}
                className="rounded-full bg-accent-fill px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-accent-fill-hover disabled:opacity-50"
              >
                {importing ? "Importing…" : `Import ${selectedCount}`}
              </button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}

/* ---------- Letterboxd CSV parsing + matching ---------- */

type LetterboxdRow = {
  title: string;
  year: number | null;
  watchedDate: string | null;
  rating: number | null;
  review: string | null;
};

/** Letterboxd's reviews.csv wraps review text in <p> paragraphs — reduce it to plain text. */
function stripReviewHtml(html: string): string {
  return html
    .replace(/<\/p>\s*<p>/gi, "\n\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/?p>/gi, "")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

/** Reads any of Letterboxd's watched.csv, diary.csv, or reviews.csv exports. */
function parseLetterboxdCsv(text: string): LetterboxdRow[] {
  const rows = parseCsvRows(text);
  if (rows.length < 2) return [];
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const nameIdx = header.indexOf("name");
  const yearIdx = header.indexOf("year");
  const ratingIdx = header.indexOf("rating");
  const reviewIdx = header.indexOf("review");
  // diary.csv has both "Date" (log date) and "Watched Date" (backdated entries) —
  // prefer the more precise one when both are present.
  const dateIdx =
    header.indexOf("watched date") !== -1
      ? header.indexOf("watched date")
      : header.indexOf("date");
  if (nameIdx === -1) return [];

  return rows
    .slice(1)
    .map((cols): LetterboxdRow | null => {
      const title = cols[nameIdx]?.trim();
      if (!title) return null;
      const year = yearIdx !== -1 ? Number(cols[yearIdx]) || null : null;
      const rating =
        ratingIdx !== -1 && cols[ratingIdx]
          ? Number(cols[ratingIdx]) || null
          : null;
      const watchedDate = dateIdx !== -1 ? cols[dateIdx]?.trim() || null : null;
      const review =
        reviewIdx !== -1 && cols[reviewIdx]?.trim()
          ? stripReviewHtml(cols[reviewIdx])
          : null;
      return { title, year, watchedDate, rating, review };
    })
    .filter((r): r is LetterboxdRow => r !== null);
}

function normTitle(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Only returns a confident match — an ambiguous title is left unmatched rather than guessed. */
async function searchAndMatch(
  type: MediaType,
  title: string,
  year: number | null,
): Promise<SearchResult | null> {
  try {
    const res = await fetch(
      `/api/search?type=${type}&q=${encodeURIComponent(title)}`,
    );
    if (!res.ok) return null;
    const data = await res.json();
    const results: SearchResult[] = data.results ?? [];
    if (results.length === 0) return null;
    const nt = normTitle(title);
    const exactYear = results.find(
      (r) => normTitle(r.title) === nt && (year == null || r.year === year),
    );
    if (exactYear) return exactYear;
    // Exact title but drifting year: films and series sometimes disagree by a
    // year (release vs premiere), so allow ±1 — but a same-name work decades
    // apart (e.g. the 1980 "Oppenheimer" series vs the 2023 film) is not it.
    const exact = results.find(
      (r) =>
        normTitle(r.title) === nt &&
        (year == null || r.year == null || Math.abs(r.year - year) <= 1),
    );
    if (exact) return exact;
    if (year != null) {
      const yearMatch = results.find((r) => r.year === year);
      if (yearMatch) return yearMatch;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Letterboxd diaries mix films and TV (K-dramas and other series get logged
 * there too). Try the section's own type first, then the other one, so most
 * entries land where the import was started and the odd exception still gets
 * matched instead of dropped.
 */
async function matchLetterboxdRow(
  title: string,
  year: number | null,
  primaryType: "movie" | "series",
  fallbackType: "movie" | "series",
): Promise<{ result: SearchResult; mediaType: "movie" | "series" } | null> {
  const primary = await searchAndMatch(primaryType, title, year);
  if (primary) return { result: primary, mediaType: primaryType };
  const fallback = await searchAndMatch(fallbackType, title, year);
  if (fallback) return { result: fallback, mediaType: fallbackType };
  return null;
}
