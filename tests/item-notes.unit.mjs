import assert from "node:assert/strict";
import { test } from "node:test";
import { asLastKnown, cleanNote, toItemRow, toNoteRows, withNotes, withoutNotes } from "../src/lib/item-notes.ts";

const row = (id, extra = {}) => ({ id, title: id, notes: null, ...extra });

test("loaded notes join their titles, and no note is a known answer", () => {
  const [a, b] = withNotes([row("a"), row("b")], new Map([["a", "Mine"]]));
  assert.deepEqual([a.notes, a.notes_loaded, b.notes, b.notes_loaded], ["Mine", true, null, true]);
});

test("a failed load never reads as no notes", () => {
  const known = [row("a", { notes: "Last seen", notes_loaded: true })];
  const [a, b] = withNotes([row("a"), row("b", { notes_loaded: true })], null, known);
  assert.equal(a.notes, "Last seen");
  assert.ok(!a.notes_loaded && !b.notes_loaded);
});

test("before the table exists, text still on the row is shown but not marked loaded", () => {
  const [a] = withNotes([row("a", { notes: "On the row" })], null);
  assert.equal(a.notes, "On the row");
  assert.ok(!a.notes_loaded);
});

test("other people's rows lose any notes and the input isn't changed", () => {
  const input = [row("a", { user_id: "friend", notes: "Theirs", notes_loaded: true })];
  const [a] = withoutNotes(input);
  assert.equal(a.notes, null);
  assert.ok(!a.notes_loaded);
  assert.equal(a.user_id, "friend");
  assert.equal(input[0].notes, "Theirs");
});

test("item rows never carry notes, so a null from a log can't blank the one in memory", () => {
  const fields = toItemRow({ id: "a", rating: 4, notes: null, notes_loaded: true });
  assert.deepEqual(fields, { id: "a", rating: 4 });
  assert.equal({ ...row("a", { notes: "Kept" }), ...fields }.notes, "Kept");
});

test("restoring a backup keeps real text only", () => {
  const items = [row("a", { notes: " Keep\nme " }), row("b", { notes: "  " }), row("c"), { id: "d" }, row("e", { notes: 7 })];
  assert.deepEqual(toNoteRows(items, "me"), [{ item_id: "a", user_id: "me", notes: "Keep\nme" }]);
  assert.equal(cleanNote(" \n"), null);
});

test("a device copy keeps the text but never the mark, and the input isn't changed", () => {
  const input = [row("a", { notes: "Seen here", notes_loaded: true })];
  assert.deepEqual(asLastKnown(input), [row("a", { notes: "Seen here" })]);
  assert.equal(input[0].notes_loaded, true);
});

test("restoring a file without a note keeps the current one", () => {
  const current = new Map([["a", " Kept as is "], ["b", "Older"], ["gone", "Not in the file"]]);
  const items = [row("a"), row("b", { notes: "From the file" }), { id: "c" }, row("a2", { notes: "  " })];
  assert.deepEqual(toNoteRows(items, "me", current), [
    { item_id: "a", user_id: "me", notes: " Kept as is " },
    { item_id: "b", user_id: "me", notes: "From the file" },
  ]);
});
