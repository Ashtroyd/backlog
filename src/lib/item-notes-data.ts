"use client";

import { supabase } from "./supabase";
import type { toNoteRows } from "./item-notes";

/**
 * All your notes by title id, or null when they couldn't be loaded in time.
 * The limit covers every page together and is short because the library waits
 * for this; backups, which can't go on without the notes, allow longer.
 */
export async function loadMyNotes(userId: string, limitMs = 4000): Promise<Map<string, string> | null> {
  const notes = new Map<string, string>();
  const signal = AbortSignal.timeout(limitMs);
  try {
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await supabase.from("item_notes").select("item_id,notes")
        .eq("user_id", userId).order("item_id").range(offset, offset + 999)
        // An open title tries again by itself.
        .abortSignal(signal).retry(false);
      if (error) throw error;
      for (const row of data) notes.set(row.item_id, row.notes);
      if (data.length < 1000) return notes;
    }
  } catch (error) {
    console.warn("Could not load notes", error);
    return null;
  }
}

/** One of your titles' notes; null means there are none. Throws if it can't tell within 10 seconds. */
export async function loadMyNote(itemId: string): Promise<string | null> {
  const { data, error } = await supabase.from("item_notes").select("notes").eq("item_id", itemId)
    .abortSignal(AbortSignal.timeout(10_000)).maybeSingle();
  if (error) throw error;
  return data?.notes ?? null;
}

/** Saves a title's note, or removes it when `notes` is null. */
export async function saveMyNote(itemId: string, notes: string | null): Promise<{ error: string | null }> {
  if (notes === null) {
    const { error } = await supabase.from("item_notes").delete().eq("item_id", itemId);
    return { error: error?.message ?? null };
  }
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return { error: "Not signed in." };
  const { error } = await supabase.from("item_notes").upsert(
    { item_id: itemId, user_id: session.user.id, notes, updated_at: new Date().toISOString() },
    { onConflict: "item_id" },
  );
  return { error: error?.message ?? null };
}

/** Puts notes back for titles that already exist. Repeating it is harmless. */
export async function restoreNotes(rows: ReturnType<typeof toNoteRows>): Promise<{ error: string | null }> {
  for (let i = 0; i < rows.length; i += 200) {
    const { error } = await supabase.from("item_notes")
      .upsert(rows.slice(i, i + 200), { onConflict: "item_id", ignoreDuplicates: true });
    if (error) return { error: error.message };
  }
  return { error: null };
}
