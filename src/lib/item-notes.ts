import type { BacklogItem } from "./types";

/**
 * Private notes live in their own owner-only table (`item_notes`), not on the
 * items row. These rules join the two for the owner's own titles.
 *
 * `notes_loaded` is the safety catch: a title only carries it when its note
 * really came from that table. Without it, `notes` is a last-known copy or
 * nothing at all, and must not be edited or read as "no notes". Anything kept
 * on the device is last-known by definition, so it never keeps the mark.
 */

/** Text ready to store, or null when there's nothing to say. */
export function cleanNote(text: string | null | undefined): string | null {
  return typeof text === "string" && text.trim() ? text.trim() : null;
}

/** Rows going to or coming from a copy on the device: same text, no mark. */
export function asLastKnown<T extends BacklogItem>(rows: T[]): T[] {
  return rows.map((row) => {
    const copy = { ...row };
    delete copy.notes_loaded;
    return copy;
  });
}

/**
 * The owner's own rows with their notes. `notes` is null when they couldn't be
 * loaded: rows then keep the last-known text, unmarked.
 */
export function withNotes(
  rows: BacklogItem[],
  notes: Map<string, string> | null,
  lastKnown: BacklogItem[] = [],
): BacklogItem[] {
  if (notes)
    return rows.map((row) => ({ ...row, notes: notes.get(row.id) ?? null, notes_loaded: true }));
  const known = new Map(lastKnown.map((item) => [item.id, item.notes]));
  return asLastKnown(rows).map((row) => ({ ...row, notes: row.notes ?? known.get(row.id) ?? null }));
}

/** Rows for anywhere but the owner's editor, which never need notes. */
export function withoutNotes<T extends BacklogItem>(rows: T[]): T[] {
  return rows.map((row) => ({ ...row, notes: null, notes_loaded: undefined }));
}

/** An item as the `items` table stores it. */
export function toItemRow<T extends Partial<BacklogItem>>(item: T): Omit<T, "notes" | "notes_loaded"> {
  const { notes: _notes, notes_loaded: _loaded, ...row } = item;
  return row;
}

/**
 * The `item_notes` rows for titles being restored from a file. Backups made by
 * an older version of the app can lack notes, so a title in the file without
 * one keeps its `current` note.
 */
export function toNoteRows(
  items: Pick<BacklogItem, "id" | "notes">[],
  userId: string,
  current: Map<string, string> = new Map(),
) {
  return items.flatMap(({ id, notes }) => {
    const text = cleanNote(notes) ?? current.get(id);
    return text ? [{ item_id: id, user_id: userId, notes: text }] : [];
  });
}
