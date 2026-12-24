import type { ItemStatus } from "./types";

/**
 * Generic CSV import: reads exports from TV Time, Trakt, Backloggd and most
 * spreadsheets by recognising common column names, then folds the rows into
 * one entry per title (TV Time and Trakt export one row per episode).
 */

export type CsvTitleRow = {
  title: string;
  year: number | null;
  /** 0.5–5 in half steps, already rescaled from the file's own scale. */
  rating: number | null;
  status: ItemStatus | null;
  /** YYYY-MM-DD: latest watch/finish date found for the title. */
  date: string | null;
  review: string | null;
  /** From a type column when the file mixes films and TV (Trakt). */
  kind: "movie" | "series" | null;
  /** How many rows were folded into this one (episodes, rewatches). */
  rows: number;
};

export type CsvImport = {
  source: "TV Time" | "Trakt" | "Backloggd" | "CSV";
  titles: CsvTitleRow[];
  /** Whether the file had a status column at all. */
  hasStatus: boolean;
};

/** Minimal RFC4180-ish CSV parser: handles quoted fields with embedded commas. */
export function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (inQuotes) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += c;
      }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (c === "\r") {
      // no-op — \n handles the row break
    } else {
      field += c;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

const key = (h: string) =>
  h
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Column aliases, most specific first. */
const ALIASES = {
  title: [
    "tv show name",
    "show name",
    "series name",
    "game name",
    "movie title",
    "show title",
    "title",
    "name",
    "game",
    "show",
    "series",
    "movie",
    "film",
  ],
  year: ["year", "release year", "released", "release date", "first aired"],
  rating: [
    "my rating",
    "your rating",
    "user rating",
    "rating",
    "score",
    "stars",
  ],
  status: ["status", "list", "state", "shelf", "category"],
  date: [
    "watched at",
    "watched date",
    "date watched",
    "last watched at",
    "completed at",
    "finished at",
    "date completed",
    "completed",
    "finished",
    "rated at",
    "date rated",
    "created at",
    "updated at",
    "date",
  ],
  review: ["review", "notes", "note", "comment", "comments"],
  kind: ["type", "title type", "media type", "kind"],
} as const;

type Field = keyof typeof ALIASES;

export function detectColumns(header: string[]): Partial<Record<Field, number>> {
  const keys = header.map(key);
  const out: Partial<Record<Field, number>> = {};
  const taken = new Set<number>();
  for (const field of Object.keys(ALIASES) as Field[]) {
    for (const alias of ALIASES[field]) {
      const idx = keys.findIndex((k, i) => k === alias && !taken.has(i));
      if (idx !== -1) {
        out[field] = idx;
        taken.add(idx);
        break;
      }
    }
  }
  return out;
}

const STATUS_WORDS: [RegExp, ItemStatus][] = [
  [/\b(drop|abandon|shelved|quit|retired)/, "dropped"],
  [/\b(hold|pause)/, "on_hold"],
  [/\b(plan|backlog|want|wish|watchlist|queue|to (play|watch)|not started)/, "backlog"],
  [/\b(playing|watching|current|progress|started|reading|continuing)/, "in_progress"],
  [/\b(complet|finish|watched|played|beat|done|seen|mastered|ended)/, "completed"],
];

export function mapStatus(value: string | undefined): ItemStatus | null {
  const v = value?.trim().toLowerCase();
  if (!v) return null;
  for (const [re, status] of STATUS_WORDS) if (re.test(v)) return status;
  return null;
}

export function parseDate(value: string | undefined): string | null {
  const v = value?.trim();
  if (!v) return null;
  const iso = v.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const t = Date.parse(v);
  if (Number.isNaN(t)) return null;
  return new Date(t).toISOString().slice(0, 10);
}

function parseYear(value: string | undefined): number | null {
  const m = value?.match(/\b(18|19|20)\d{2}\b/);
  return m ? Number(m[0]) : null;
}

function parseKind(value: string | undefined): "movie" | "series" | null {
  const v = value?.trim().toLowerCase() ?? "";
  if (/movie|film/.test(v)) return "movie";
  if (/show|series|episode|tv|season/.test(v)) return "series";
  return null;
}

/**
 * Rescale a file's ratings to Backlog's 0.5–5 stars. The scale is guessed
 * from the largest value in the file: ≤5 stars, ≤10 points, else ≤100.
 */
export function rescaleRatings(values: (number | null)[]): (number | null)[] {
  const max = Math.max(0, ...values.filter((v): v is number => v != null));
  const divisor = max <= 5 ? 1 : max <= 10 ? 2 : 20;
  return values.map((v) => {
    if (v == null || !(v > 0)) return null;
    const stars = Math.round((v / divisor) * 2) / 2;
    return Math.min(5, Math.max(0.5, stars));
  });
}

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

function detectSource(header: string[]): CsvImport["source"] {
  const keys = header.map(key);
  if (keys.some((k) => k.startsWith("tv show"))) return "TV Time";
  if (keys.some((k) => k.includes("trakt"))) return "Trakt";
  if (keys.some((k) => k === "game name" || k === "platform" || k === "platforms"))
    return "Backloggd";
  return "CSV";
}

/** Status precedence when rows for one title disagree (e.g. rewatches). */
const STATUS_RANK: Record<ItemStatus, number> = {
  completed: 5,
  in_progress: 4,
  on_hold: 3,
  dropped: 2,
  backlog: 1,
};

export function parseGenericCsv(text: string): CsvImport | null {
  const rows = parseCsvRows(text);
  if (rows.length < 2) return null;
  const header = rows[0];
  const col = detectColumns(header);
  if (col.title == null) return null;
  const cell = (r: string[], f: Field) =>
    col[f] != null ? r[col[f] as number] : undefined;

  const rawRatings = rows
    .slice(1)
    .map((r) => {
      const n = Number(cell(r, "rating")?.trim());
      return Number.isFinite(n) ? n : null;
    });
  const ratings = rescaleRatings(rawRatings);

  const byKey = new Map<string, CsvTitleRow>();
  rows.slice(1).forEach((r, i) => {
    const title = cell(r, "title")?.trim();
    if (!title) return;
    const year = parseYear(cell(r, "year"));
    const kind = parseKind(cell(r, "kind"));
    const k = `${fold(title)}|${year ?? ""}|${kind ?? ""}`;
    const next: CsvTitleRow = {
      title,
      year,
      rating: ratings[i],
      status: mapStatus(cell(r, "status")),
      date: parseDate(cell(r, "date")),
      review: cell(r, "review")?.trim() || null,
      kind,
      rows: 1,
    };
    const prev = byKey.get(k);
    if (!prev) {
      byKey.set(k, next);
      return;
    }
    prev.rows += 1;
    prev.rating = next.rating ?? prev.rating;
    prev.review = prev.review ?? next.review;
    if (next.date && (!prev.date || next.date > prev.date)) prev.date = next.date;
    if (
      next.status &&
      (!prev.status || STATUS_RANK[next.status] > STATUS_RANK[prev.status])
    )
      prev.status = next.status;
  });

  return {
    source: detectSource(header),
    titles: [...byKey.values()],
    hasStatus: col.status != null,
  };
}
