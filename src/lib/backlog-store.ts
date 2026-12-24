"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./supabase";
import { offlineGet, offlineSet } from "./offline-store";
import { onSteamChange } from "./steam-client";
import { useOnline } from "./use-online";
import { asLastKnown, cleanNote, toItemRow, toNoteRows, withNotes } from "./item-notes";
import { loadMyNotes, restoreNotes, saveMyNote } from "./item-notes-data";
import type { WatchInput } from "./watch-history";
import {
  buildBackup,
  looksLikeItem,
  parseBackup,
  planRestore,
  planUndo,
  type CurrentLibrary,
  type ItemPatch,
  type UndoPlan,
} from "./backup";
import type { DiaryInput } from "./diary";
import type {
  BacklogItem,
  ItemMeta,
  ItemStatus,
  MediaType,
  Profile,
} from "./types";

/**
 * Cloud persistence: the library lives in the `items` table in Supabase,
 * scoped per user by RLS. Reads happen on mount; writes are optimistic.
 * On first sign-in, anything left over from the old localStorage era is
 * uploaded once, then kept locally under a `:migrated` key as a backup.
 */

const LEGACY_KEY = "backlog:v1";

/* ---------- session ---------- */

export function useSession() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) =>
      setSession(s),
    );
    return () => sub.subscription.unsubscribe();
  }, []);

  return { session, ready };
}

export const AuthContext = createContext<{
  session: Session | null;
  profile: Profile | null;
  setProfile: (p: Profile) => void;
}>({
  session: null,
  profile: null,
  setProfile: () => {},
});
export const useAuth = () => useContext(AuthContext);

/* ---------- items ---------- */

export type AddInput = {
  mediaType: MediaType;
  externalId: string;
  title: string;
  coverUrl: string | null;
  releaseYear: number | null;
  genres: string[];
  meta: ItemMeta;
};

/** An item pulled from an external library (Steam/MAL/Letterboxd), ready for bulkAdd. */
export type ImportInput = AddInput & {
  status?: ItemStatus;
  rating?: number | null;
  review?: string | null;
  progress?: number | null;
  hoursPlayed?: number | null;
  startedAt?: string | null;
  completedAt?: string | null;
};

export type UpdatePatch = {
  /** Atomic watch log + progress update; never combined with other edits. */
  watch?: WatchInput;
  undoWatch?: string;
  /** A dated diary entry (Log sheet); like watch, never combined with other edits. */
  log?: DiaryInput;
  status?: ItemStatus;
  /** Only with status: puts back the original finish date when undoing. */
  completed_at?: string | null;
  rating?: number | null;
  review?: string | null;
  is_private?: boolean;
  is_favorite?: boolean;
  started_at?: string | null;
  progress?: number | null;
  hours_played?: number | null;
  notes?: string | null;
  pinned_at?: string | null;
  live_service?: boolean;
  current_thoughts?: string | null;
};

/** Builds the items field set for a patch, trimming text and deriving
    completed_at/meta. Notes have their own table (see updateItemDirect). */
function normalizeUpdateFields(
  existing: BacklogItem | undefined,
  patch: UpdatePatch,
): Record<string, unknown> {
  const now = new Date().toISOString();
  const fields: Record<string, unknown> = { updated_at: now };
  if (patch.status !== undefined) {
    fields.status = patch.status;
    fields.completed_at =
      patch.status === "completed"
        ? (patch.completed_at ?? existing?.completed_at ?? now)
        : null;
    // Once a title moves out of the backlog, the "out now" nudge is done.
    if (patch.status !== "backlog" && existing?.meta?._outNow) {
      const { _outNow: _dropped, ...rest } = existing.meta;
      fields.meta = rest;
    }
  }
  if (patch.rating !== undefined) fields.rating = patch.rating;
  if (patch.review !== undefined) {
    fields.review = patch.review?.trim() ? patch.review.trim() : null;
  }
  if (patch.is_private !== undefined) fields.is_private = patch.is_private;
  if (patch.started_at !== undefined) fields.started_at = patch.started_at;
  if (patch.is_favorite !== undefined) fields.is_favorite = patch.is_favorite;
  if (patch.progress !== undefined) fields.progress = patch.progress;
  if (patch.hours_played !== undefined)
    fields.hours_played = patch.hours_played;
  if (patch.pinned_at !== undefined) fields.pinned_at = patch.pinned_at;
  if (patch.live_service !== undefined)
    fields.live_service = patch.live_service;
  if (patch.current_thoughts !== undefined) {
    fields.current_thoughts = patch.current_thoughts?.trim()
      ? patch.current_thoughts.trim()
      : null;
  }
  return fields;
}

/** One-time upload of items from the app's localStorage era. */
async function importLegacyLocalItems(userId: string) {
  const raw = localStorage.getItem(LEGACY_KEY);
  if (!raw) return;

  let local: unknown;
  try {
    local = JSON.parse(raw);
  } catch {
    localStorage.removeItem(LEGACY_KEY);
    return;
  }
  const valid = Array.isArray(local) ? local.filter(looksLikeItem) : [];

  if (valid.length) {
    // Only seed an empty account — never clobber existing cloud data.
    // Scope to the owner: friends' items are now readable too, via RLS.
    const { count, error } = await supabase
      .from("items")
      .select("*", { count: "exact", head: true })
      .eq("user_id", userId);
    if (error) throw error;
    if ((count ?? 0) === 0) {
      const { error: insertError } = await supabase
        .from("items")
        .insert(valid.map((i) => ({ ...toItemRow(i), user_id: userId })));
      if (insertError) throw insertError;
    }
    // Outside the check above, so a try that stopped after the titles went up
    // still brings their notes next time.
    const notes = toNoteRows(valid, userId);
    for (let i = 0; i < notes.length; i += 100) {
      const chunk = notes.slice(i, i + 100);
      const { data: mine, error: mineError } = await supabase.from("items").select("id")
        .eq("user_id", userId).in("id", chunk.map((n) => n.item_id));
      if (mineError) throw mineError;
      const ids = new Set(mine.map((row) => row.id));
      const restored = await restoreNotes(chunk.filter((n) => ids.has(n.item_id)));
      if (restored.error) throw new Error(restored.error);
    }
  }

  // Keep a local copy as a safety net, but stop re-importing.
  localStorage.setItem(`${LEGACY_KEY}:migrated`, raw);
  localStorage.removeItem(LEGACY_KEY);
}

/**
 * Session-scoped in-memory cache so switching between section tabs shows the
 * last-known items instantly while a background refetch revalidates.
 */
const itemsCache = {
  userId: null as string | null,
  map: new Map<MediaType, BacklogItem[]>(),
};

function cacheGet(userId: string, mediaType: MediaType): BacklogItem[] | null {
  return itemsCache.userId === userId
    ? (itemsCache.map.get(mediaType) ?? null)
    : null;
}

function cacheSet(userId: string, mediaType: MediaType, items: BacklogItem[]) {
  if (itemsCache.userId !== userId) {
    itemsCache.userId = userId;
    itemsCache.map.clear();
  }
  itemsCache.map.set(mediaType, items);
  // And on the device, so the section opens offline or after a relaunch.
  void offlineSet(offlineKey(userId, mediaType), asLastKnown(items));
}

const offlineKey = (userId: string, mediaType: MediaType) => `items:${userId}:${mediaType}`;

const MEDIA_TYPES: MediaType[] = ["game", "movie", "series", "anime"];
async function savedCopy(userId: string, mediaType: MediaType) {
  const copy = await offlineGet<BacklogItem[]>(offlineKey(userId, mediaType));
  return copy && asLastKnown(copy);
}
const savedCopies = (userId: string) => Promise.all(MEDIA_TYPES.map((type) => savedCopy(userId, type)));

/** Your own rows with their notes, or the device's last-known text if those didn't load. */
async function withMyNotes(rows: BacklogItem[], notes: Map<string, string> | null, userId: string) {
  if (notes) return withNotes(rows, notes);
  return withNotes(rows, null, (await savedCopies(userId)).flatMap((copy) => copy ?? []));
}

export function useBacklog(mediaType: MediaType) {
  const { session } = useAuth();
  const userId = session?.user?.id ?? null;

  const cached = userId ? cacheGet(userId, mediaType) : null;
  const [items, setItems] = useState<BacklogItem[]>(cached ?? []);
  const [ready, setReady] = useState(cached !== null);
  const [loadError, setLoadError] = useState<string | null>(null);

  /** Update state and keep the tab-switch cache in step. */
  const commit = useCallback(
    (next: BacklogItem[] | ((previous: BacklogItem[]) => BacklogItem[])) => {
      setItems((previous) => {
        const resolved = typeof next === "function" ? next(previous) : next;
        if (userId) cacheSet(userId, mediaType, resolved);
        return resolved;
      });
    },
    [userId, mediaType],
  );

  const online = useOnline();

  // A Steam sync changes hours and statuses on the server: read them again.
  const [steamVersion, setSteamVersion] = useState(0);
  useEffect(
    () => (mediaType === "game" ? onSteamChange(() => setSteamVersion((v) => v + 1)) : undefined),
    [mediaType],
  );

  useEffect(() => {
    if (!userId) return undefined;
    let alive = true;
    let fresh = false;
    let haveCopy = cacheGet(userId, mediaType) !== null;
    // No copy in memory (a cold start): paint the device's copy while the
    // network answers — or instead of it, offline.
    if (!haveCopy) {
      savedCopy(userId, mediaType).then((saved) => {
        if (!alive || fresh || !saved) return;
        haveCopy = true;
        itemsCache.userId = userId;
        itemsCache.map.set(mediaType, saved);
        setItems(saved);
        setReady(true);
      });
    }
    (async () => {
      try {
        if (!online) throw new Error("offline");
        await importLegacyLocalItems(userId);
        const [{ data, error }, notes] = await Promise.all([
          supabase
            .from("items")
            .select("*")
            .eq("user_id", userId)
            .eq("media_type", mediaType)
            .order("created_at", { ascending: false }),
          loadMyNotes(userId),
        ]);
        if (error) throw error;
        const loaded = await withMyNotes(data as BacklogItem[], notes, userId);
        fresh = true;
        if (alive) {
          cacheSet(userId, mediaType, loaded);
          setItems(loaded);
          setLoadError(null);
          setReady(true);
        }
      } catch (err) {
        if (online) console.warn("Could not load items from Supabase", err);
        if (!alive) return;
        // Give the device copy a moment to land before calling it an error.
        await savedCopy(userId, mediaType);
        if (!alive || haveCopy) return;
        setLoadError(
          online
            ? "Couldn't load your library. Check your connection and try again."
            : "You're offline, and this section hasn't been saved on this device yet.",
        );
        setReady(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, [userId, mediaType, online, steamVersion]);

  const add = useCallback(
    async (input: AddInput): Promise<{ error: string | null }> => {
      if (!userId) return { error: "Not signed in." };
      if (
        items.some(
          (i) =>
            i.media_type === input.mediaType &&
            i.external_id === input.externalId,
        )
      ) {
        return { error: "duplicate" };
      }
      const now = new Date().toISOString();
      const item: BacklogItem = {
        id: crypto.randomUUID(),
        media_type: input.mediaType,
        external_id: input.externalId,
        title: input.title,
        cover_url: input.coverUrl,
        release_year: input.releaseYear,
        genres: input.genres,
        meta: input.meta,
        status: "backlog",
        rating: null,
        review: null,
        is_private: false,
        is_favorite: false,
        started_at: null,
        progress: null,
        hours_played: null,
        notes: null,
        notes_loaded: true,
        pinned_at: null,
        live_service: false,
        current_thoughts: null,
        created_at: now,
        updated_at: now,
        completed_at: null,
      };
      const { error } = await supabase
        .from("items")
        .insert({ ...toItemRow(item), user_id: userId });
      if (error) {
        if (error.code === "23505") return { error: "duplicate" };
        return { error: error.message };
      }
      commit([item, ...items]);
      return { error: null };
    },
    [items, userId, commit],
  );

  /**
   * Bulk-insert items pulled from an external library import. Dedupes against
   * what's already in the library (and within the batch itself) by external
   * id, then writes in a few chunked inserts rather than one round trip per
   * title — an import can easily carry hundreds of rows.
   */
  const bulkAdd = useCallback(
    async (
      inputs: ImportInput[],
    ): Promise<{ added: number; skipped: number; error: string | null }> => {
      if (!userId)
        return { added: 0, skipped: inputs.length, error: "Not signed in." };

      // Namespaced by media type: an import batch can carry mixed types (a
      // Letterboxd row might resolve to a series, not a film), and external
      // ids are only unique per (user, media_type) — see migration 0001.
      const key = (mt: string, id: string) => `${mt}:${id}`;
      const existingKeys = new Set(
        items.map((i) => key(i.media_type, i.external_id)),
      );
      const seen = new Set<string>();
      const now = new Date().toISOString();
      const rows: BacklogItem[] = [];
      for (const input of inputs) {
        const k = key(input.mediaType, input.externalId);
        if (existingKeys.has(k) || seen.has(k)) continue;
        seen.add(k);
        const status = input.status ?? "backlog";
        rows.push({
          id: crypto.randomUUID(),
          media_type: input.mediaType,
          external_id: input.externalId,
          title: input.title,
          cover_url: input.coverUrl,
          release_year: input.releaseYear,
          genres: input.genres,
          meta: input.meta,
          status,
          rating: input.rating ?? null,
          review: input.review?.trim() ? input.review.trim() : null,
          is_private: false,
          is_favorite: false,
          started_at: input.startedAt ?? null,
          progress: input.progress ?? null,
          hours_played: input.hoursPlayed ?? null,
          notes: null,
          notes_loaded: true,
          pinned_at: null,
          live_service: false,
          current_thoughts: null,
          created_at: now,
          updated_at: now,
          completed_at:
            status === "completed"
              ? (input.completedAt ?? input.startedAt ?? now)
              : null,
        });
      }
      const skipped = inputs.length - rows.length;
      if (rows.length === 0) return { added: 0, skipped, error: null };

      // Rows for another media type still get written below (a Letterboxd
      // import can resolve some titles to series), but only this hook's own
      // media type is merged into local state — otherwise a series row would
      // briefly render on the Movies page until the next fetch sorts it out.
      const CHUNK = 200;
      const inserted: BacklogItem[] = [];
      for (let i = 0; i < rows.length; i += CHUNK) {
        const chunk = rows.slice(i, i + CHUNK);
        const { error } = await supabase
          .from("items")
          .insert(chunk.map((r) => ({ ...toItemRow(r), user_id: userId })));
        if (error) {
          const committedSoFar = inserted.filter(
            (r) => r.media_type === mediaType,
          );
          if (committedSoFar.length) commit([...committedSoFar, ...items]);
          return { added: inserted.length, skipped, error: error.message };
        }
        inserted.push(...chunk);
      }
      commit([...inserted.filter((r) => r.media_type === mediaType), ...items]);
      return { added: inserted.length, skipped, error: null };
    },
    [items, userId, mediaType, commit],
  );

  const update = useCallback(
    async (
      id: string,
      patch: UpdatePatch,
    ): Promise<{ error: string | null; fields?: Record<string, unknown> }> => {
      const item = items.find((i) => i.id === id);
      if (!item) return { error: "That title is no longer in your library." };
      try {
        const result = await updateItemDirect(item, patch);
        if (result.error) {
          const { savedNote } = result;
          if (savedNote)
            commit((previous) => previous.map((i) => (i.id === id ? { ...i, ...savedNote } : i)));
          return result;
        }
        commit((previous) =>
          previous.map((i) => {
            if (i.id === id) return { ...i, ...result.fields } as BacklogItem;
            if (patch.is_favorite === true && i.is_favorite)
              return { ...i, is_favorite: false };
            return i;
          }),
        );
        return { error: null, fields: result.fields };
      } catch {
        return {
          error:
            "Couldn't save your changes — check your connection and try again.",
        };
      }
    },
    [items, commit],
  );

  /**
   * Merge freshly-fetched source details into an item (cover, year, genres,
   * scores). Flags `_outNow` when a previously-upcoming title has released.
   */
  const applyDetails = useCallback(
    (
      id: string,
      fresh: {
        coverUrl: string | null;
        year: number | null;
        genres: string[];
        meta: ItemMeta;
      },
    ) => {
      const existing = items.find((i) => i.id === id);
      if (!existing) return;
      const currentYear = new Date().getFullYear();
      const wasUpcoming =
        existing.release_year != null && existing.release_year > currentYear;
      const nowReleased = fresh.year != null && fresh.year <= currentYear;
      const meta: ItemMeta = {
        ...existing.meta,
        ...fresh.meta,
        _refreshedAt: new Date().toISOString(),
        _outNow:
          (wasUpcoming && nowReleased) || existing.meta?._outNow || undefined,
      };
      const fields = {
        cover_url: fresh.coverUrl ?? existing.cover_url,
        release_year: fresh.year ?? existing.release_year,
        genres: fresh.genres.length ? fresh.genres : existing.genres,
        meta,
      };
      commit(items.map((i) => (i.id === id ? { ...i, ...fields } : i)));
      supabase
        .from("items")
        .update(fields)
        .eq("id", id)
        .then(({ error }) => {
          if (error) console.warn("Refresh sync failed", error);
        });
    },
    [items, commit],
  );

  const remove = useCallback(
    async (id: string): Promise<{ error: string | null }> => {
      const { error } = await supabase.from("items").delete().eq("id", id);
      if (!error) commit((previous) => previous.filter((i) => i.id !== id));
      return { error: error?.message ?? null };
    },
    [commit],
  );

  return {
    items,
    ready,
    loadError,
    add,
    bulkAdd,
    update,
    remove,
    applyDetails,
  };
}

/**
 * Same field normalization as useBacklog's update, for editing a single item
 * outside any section hook — used by the homescreen's recent-reviews and
 * top-picks shelves, which span multiple media types at once so there's no
 * single `useBacklog(mediaType)` instance to reuse.
 */
export async function updateItemDirect(
  item: BacklogItem,
  patch: UpdatePatch,
): Promise<{
  error: string | null;
  fields: Record<string, unknown>;
  /** With an error: the note did save, though the rest didn't. */
  savedNote?: Pick<BacklogItem, "notes" | "notes_loaded">;
}> {
  if (patch.watch || patch.undoWatch) {
    if (Object.keys(patch).length !== 1) return { error: "Save other changes before logging episodes.", fields: {} };
    const watch = patch.watch;
    const { data, error } = watch
      ? await supabase.rpc("log_episode_watch", {
          p_item_id: item.id, p_expected_progress: item.progress ?? 0,
          p_request_id: watch.requestId, p_watched_on: watch.watchedOn,
          p_episodes: watch.episodes, p_rewatch: watch.rewatch,
        })
      : await supabase.rpc("undo_episode_watch", { p_item_id: item.id, p_session_id: patch.undoWatch });
    return { error: error?.message ?? (!data ? "Couldn't save this watch log." : null), fields: toItemRow(data ?? {}) };
  }
  if (patch.log) {
    if (Object.keys(patch).length !== 1) return { error: "Save other changes before logging.", fields: {} };
    const log = patch.log;
    const { data, error } = await supabase.rpc("log_diary_entry", {
      p_request_id: log.requestId, p_item_id: item.id, p_logged_on: log.loggedOn,
      p_minutes: log.minutes, p_rating: log.rating, p_note: log.note,
      p_rewatch: log.rewatch, p_finished: log.finished,
    });
    return { error: error?.message ?? (!data ? "Couldn't save this log." : null), fields: toItemRow(data ?? {}) };
  }
  const fields = normalizeUpdateFields(item, patch);

  if (patch.is_favorite === true) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) {
      const { error } = await supabase
        .from("items")
        .update({ is_favorite: false })
        .eq("user_id", user.id)
        .eq("media_type", item.media_type)
        .eq("is_favorite", true)
        .neq("id", item.id);
      if (error) return { error: error.message, fields };
    }
  }
  // The note goes first: if it fails nothing else is saved, and if the title
  // fails after it, saving again writes the same note.
  let savedNote: Pick<BacklogItem, "notes" | "notes_loaded"> | undefined;
  if (patch.notes !== undefined) {
    const notes = cleanNote(patch.notes);
    const { error } = await saveMyNote(item.id, notes);
    if (error) return { error, fields };
    savedNote = { notes, notes_loaded: true };
  }
  const { error } = await supabase
    .from("items")
    .update(fields)
    .eq("id", item.id)
    .select("id")
    .single();
  if (error) return { error: error.message, fields, savedNote };
  return { error: null, fields: { ...fields, ...savedNote } };
}

/** Deletes a single item outside any section hook (see updateItemDirect). */
export async function removeItemDirect(
  id: string,
): Promise<{ error: string | null }> {
  const { error } = await supabase.from("items").delete().eq("id", id);
  return { error: error?.message ?? null };
}

/**
 * Insert one item into the signed-in user's library, outside any section hook
 * (used by the recommendations grid). Started/status default in the DB.
 */
export async function addItemToLibrary(
  input: AddInput,
): Promise<{ error: string | null }> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Not signed in." };
  const { error } = await supabase.from("items").insert({
    user_id: user.id,
    media_type: input.mediaType,
    external_id: input.externalId,
    title: input.title,
    cover_url: input.coverUrl,
    release_year: input.releaseYear,
    genres: input.genres,
    meta: input.meta,
  });
  if (error) {
    if (error.code === "23505") return { error: "duplicate" };
    return { error: error.message };
  }
  return { error: null };
}

/* ---------- homescreen ---------- */

/** Every items row of yours, without notes, in pages (the API stops at 1,000). */
async function loadMyRows(userId: string): Promise<BacklogItem[]> {
  const rows: BacklogItem[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await supabase.from("items").select("*")
      .eq("user_id", userId).order("id").range(offset, offset + 999);
    if (error) throw error;
    rows.push(...(data as BacklogItem[]));
    if (data.length < 1000) return rows;
  }
}

/** Every item in the signed-in user's library, across all media types. */
export async function fetchAllMyItems(userId: string): Promise<BacklogItem[]> {
  try {
    if (!navigator.onLine) throw new Error("offline");
    const [rows, notes] = await Promise.all([loadMyRows(userId), loadMyNotes(userId)]);
    const items = await withMyNotes(rows, notes, userId);
    const { data: { session } } = await supabase.auth.getSession();
    // A sign-out while this request was in flight must not repopulate the cache.
    if (session?.user.id === userId) {
      for (const type of MEDIA_TYPES) cacheSet(userId, type, items.filter((item) => item.media_type === type));
    }
    return items;
  } catch (error) {
    const copies = await savedCopies(userId);
    if (copies.some((copy) => copy !== null)) return copies.flatMap((copy) => copy ?? []);
    throw error;
  }
}

/** The user's most recently-written reviews or current-thoughts, across all media types. */
export async function fetchRecentReviews(
  userId: string,
  limit = 6,
): Promise<BacklogItem[]> {
  const [{ data, error }, notes] = await Promise.all([
    supabase
      .from("items")
      .select("*")
      .eq("user_id", userId)
      .or("review.not.is.null,current_thoughts.not.is.null")
      .order("updated_at", { ascending: false })
      .limit(limit),
    loadMyNotes(userId),
  ]);
  if (error) throw error;
  return withMyNotes((data as BacklogItem[]) ?? [], notes, userId);
}

/** Titles currently in progress, most recently touched first — the "pick back up" shelf. */
export async function fetchContinueItems(
  userId: string,
  limit = 8,
): Promise<BacklogItem[]> {
  const [{ data, error }, notes] = await Promise.all([
    supabase
      .from("items")
      .select("*")
      .eq("user_id", userId)
      .eq("status", "in_progress")
      .order("updated_at", { ascending: false })
      .limit(limit),
    loadMyNotes(userId),
  ]);
  if (error) throw error;
  return withMyNotes((data as BacklogItem[]) ?? [], notes, userId);
}

/* ---------- backup ---------- */

const INSERT_CHUNK = 500;
/** Ids per `in.(…)` filter, short enough for a URL. */
const ID_CHUNK = 100;
/** Title updates in flight at once. */
const PATCH_PARALLEL = 8;

type BackupTable = "items" | "episode_watch_sessions" | "diary_entries" | "episode_ratings" | "top_picks" | "item_notes";

/** Every backed-up table the user owns, read in full (paged). */
async function readLibrary(userId: string) {
  return Promise.all([
    fetchAllRows("items", userId),
    fetchAllRows("episode_watch_sessions", userId),
    loadMyNotes(userId, 30_000),
    fetchAllRows("diary_entries", userId),
    fetchAllRows("episode_ratings", userId, ["item_id", "kind", "key"]),
    fetchAllRows("top_picks", userId),
  ]);
}

/** Downloads the whole cloud library, with private notes, watch history, diary, episode ratings and top picks, as a JSON backup file. */
export async function exportBacklog() {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Not signed in.");
  const [items, sessions, notes, diaryEntries, episodeRatings, topPicks] = await readLibrary(user.id);
  // No file is better than one that quietly leaves the notes out.
  if (!notes) throw new Error("Couldn't load your notes.");
  const backup = buildBackup(items, sessions, notes, new Date(), { diaryEntries, episodeRatings, topPicks });
  const blob = new Blob([JSON.stringify(backup, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `backlog-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

/** Every row the user owns in a table, in a stable order, paged past the API's 1,000-row cap. */
async function fetchAllRows(
  table: Exclude<BackupTable, "item_notes">,
  userId: string,
  order: string[] = ["created_at", "id"],
): Promise<Record<string, unknown>[]> {
  const rows: Record<string, unknown>[] = [];
  const page = 1000;
  for (let from = 0; ; from += page) {
    let query = supabase.from(table).select("*").eq("user_id", userId);
    for (const column of order) query = query.order(column, { ascending: true });
    const { data, error } = await query.range(from, from + page - 1);
    if (error) throw error;
    rows.push(...((data ?? []) as Record<string, unknown>[]));
    if (!data || data.length < page) return rows;
  }
}

/** Inserts in chunks (or adds missing rows only, with `skipExisting`); returns the first error message, or null. */
async function insertAll(
  table: BackupTable,
  rows: object[],
  skipExisting?: { onConflict: string },
): Promise<string | null> {
  for (let i = 0; i < rows.length; i += INSERT_CHUNK) {
    const chunk = rows.slice(i, i + INSERT_CHUNK);
    const { error } = skipExisting
      ? await supabase.from(table).upsert(chunk, { onConflict: skipExisting.onConflict, ignoreDuplicates: true })
      : await supabase.from(table).insert(chunk);
    if (error) return error.message;
  }
  return null;
}

/** Writes notes, replacing any already there; returns an error message, or null. */
async function upsertNotes(rows: object[]): Promise<string | null> {
  for (let i = 0; i < rows.length; i += INSERT_CHUNK) {
    const { error } = await supabase.from("item_notes").upsert(rows.slice(i, i + INSERT_CHUNK), { onConflict: "item_id" });
    if (error) return error.message;
  }
  return null;
}

/** Deletes the user's rows by id (or `column`); returns an error message, or null. */
async function deleteIds(table: BackupTable, ids: string[], userId: string, column = "id"): Promise<string | null> {
  for (let i = 0; i < ids.length; i += ID_CHUNK) {
    const { error } = await supabase.from(table).delete().eq("user_id", userId).in(column, ids.slice(i, i + ID_CHUNK));
    if (error) return error.message;
  }
  return null;
}

/**
 * Updates titles by id, a few at a time. With `mustExist`, a title that no
 * longer exists (a policy or another device) counts as a failure, since a
 * blocked update gives no error, only zero rows.
 */
async function patchItems(patches: ItemPatch[], userId: string, mustExist: boolean): Promise<string | null> {
  for (let i = 0; i < patches.length; i += PATCH_PARALLEL) {
    const results = await Promise.all(
      patches.slice(i, i + PATCH_PARALLEL).map(({ id, patch }) =>
        supabase.from("items").update(patch).eq("id", id).eq("user_id", userId).select("id"),
      ),
    );
    for (const { data, error } of results) {
      if (error) return error.message;
      if (mustExist && !data?.length) return "A title changed on another device while restoring.";
    }
  }
  return null;
}

/** Runs every step of an undo, even after one fails; returns the failures, or null. */
async function runUndo(undo: UndoPlan, userId: string, reachedRemove: boolean): Promise<string | null> {
  const failures: string[] = [];
  const step = async (run: () => Promise<string | null>) => {
    const failure = await run();
    if (failure) failures.push(failure);
  };
  await step(() => deleteIds("episode_watch_sessions", undo.deleteSessions, userId));
  await step(() => deleteIds("diary_entries", undo.deleteDiaryEntries, userId));
  await step(() => deleteIds("top_picks", undo.deleteTopPicks, userId));
  // Once removed titles are deleted, their picks come back with reinsertChildren instead.
  if (!reachedRemove) await step(() => insertAll("top_picks", undo.reinsertClearedPicks, { onConflict: "id" }));
  for (const { item_id, kind, keys } of undo.deleteEpisodeRatings) {
    await step(async () => {
      const { error } = await supabase.from("episode_ratings").delete()
        .eq("user_id", userId).eq("item_id", item_id).eq("kind", kind).in("key", keys);
      return error?.message ?? null;
    });
  }
  await step(() => upsertNotes(undo.putNotes));
  await step(() => deleteIds("item_notes", undo.clearNotes, userId, "item_id"));
  // Deleting the added titles also clears anything written under them (cascade).
  await step(() => deleteIds("items", undo.deleteItems, userId));
  await step(() => patchItems(undo.park, userId, false));
  if (reachedRemove) await step(() => insertAll("items", undo.reinsertItems, { onConflict: "id" }));
  await step(() => patchItems(undo.restore, userId, false));
  if (reachedRemove) {
    const back = undo.reinsertChildren;
    await step(() => insertAll("episode_watch_sessions", back.sessions, { onConflict: "id" }));
    await step(() => insertAll("diary_entries", back.diaryEntries, { onConflict: "id" }));
    await step(() => insertAll("episode_ratings", back.episodeRatings, { onConflict: "item_id,kind,key" }));
    await step(() => insertAll("top_picks", back.topPicks, { onConflict: "id" }));
    await step(() => insertAll("item_notes", back.notes, { onConflict: "item_id" }));
  }
  return failures.length ? failures.join(" / ") : null;
}

/**
 * Restores a backup file in place (see `planRestore`): titles in the file
 * keep their ids and everything tied to them, rows the file has and the
 * account lacks are added, and titles the file lacks are deleted last. If any
 * write fails, every change is undone from the snapshot read first.
 */
export async function importBacklog(
  text: string,
  userId: string,
): Promise<{ count: number; watchCount: number; removed: number } | { error: string }> {
  const parsed = parseBackup(text);
  if ("error" in parsed) return parsed;

  let current: CurrentLibrary;
  try {
    const [items, sessions, notes, diaryEntries, episodeRatings, topPicks] = await readLibrary(userId);
    // Nothing is changed until we know the notes can be put back.
    if (!notes) return { error: "Couldn't read your notes, so nothing was changed. Try again." };
    current = { items, sessions, notes, diaryEntries, episodeRatings, topPicks };
  } catch (e) {
    return { error: `Couldn't read your library, so nothing was changed. ${(e as Error).message ?? ""}`.trim() };
  }
  const plan = planRestore(parsed, current, userId);

  let reachedRemove = false;
  // Notes go after their titles: item_notes needs the items row to exist.
  const failure =
    (await patchItems(plan.park, userId, true)) ??
    (await patchItems(plan.update, userId, true)) ??
    (await insertAll("items", plan.insert)) ??
    (await insertAll("episode_watch_sessions", plan.sessions)) ??
    (await insertAll("diary_entries", plan.diaryEntries)) ??
    (await insertAll("episode_ratings", plan.episodeRatings)) ??
    (await deleteIds("top_picks", plan.clearTopPicks, userId)) ??
    (await insertAll("top_picks", plan.topPicks)) ??
    (await upsertNotes(plan.notes.map(({ previous: _previous, ...row }) => row))) ??
    ((reachedRemove = true), await deleteIds("items", plan.remove, userId));
  if (!failure) return { count: parsed.items.length, watchCount: plan.sessions.length, removed: plan.remove.length };

  const undoFailure = await runUndo(planUndo(plan, current, userId), userId, reachedRemove);
  if (undoFailure) {
    return {
      error: `Restore failed, and putting your library back also failed, so some titles or what's tied to them may be wrong or missing. Keep your backup file. ${failure} / ${undoFailure}`,
    };
  }
  return {
    error: `Restore failed, so your library was put back as it was. ${failure}`,
  };
}
