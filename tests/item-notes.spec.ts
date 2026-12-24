import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

const API = 'http://127.0.0.1:3101';
const NOTES = '**/rest/v1/item_notes*';
const ITEMS = '**/rest/v1/items*';

async function signIn(page: Page) {
  await page.addInitScript(() => localStorage.setItem('backlog:tourSeen', 'true'));
  await page.goto('/');
  await expect(page.locator('.boot-signed-out')).toHaveCount(0);
  await page.getByRole('textbox', { name: /email/i }).fill('reviewer@example.test');
  await page.getByLabel('Password', { exact: true }).fill('review-only');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Diary' }).first()).toBeVisible();
}

/** Forgets the library this device has saved. */
const clearDeviceCopy = (page: Page) => page.evaluate(() => new Promise((done) => { const r = indexedDB.open('backlog'); r.onsuccess = () => { const t = r.result.transaction('cache', 'readwrite'); t.objectStore('cache').clear(); t.oncomplete = () => { r.result.close(); done(null); }; }; }));

test('private notes save, survive logging and backups, and are never wiped by a failed load', async ({ page, request }) => {
  test.skip(!test.info().config.metadata.isolatedWatchHistory, 'Run with tests/support/watch-history.config.ts and synthetic accounts.');
  const state = async () => (await (await request.get(`${API}/__review/state`)).json());
  const saved = async (id: string) => (await state()).itemNotes.find((n: { item_id: string }) => n.item_id === id)?.notes ?? null;
  const box = page.getByLabel('Private notes');
  const save = page.getByRole('button', { name: 'Save', exact: true });
  await signIn(page);

  // Write one, and find it again after a reload.
  await page.goto('/games');
  await page.getByRole('button', { name: 'Open Firewatch' }).click();
  await box.fill('Ask about the tower.');
  await save.click();
  await expect.poll(() => saved('game-4')).toBe('Ask about the tower.');
  expect((await state()).items.every((i: { notes: unknown }) => i.notes === null)).toBe(true);
  await page.reload();
  await page.getByRole('button', { name: 'Open Firewatch' }).click();
  await expect(box).toHaveValue('Ask about the tower.');

  // Saving something else sends no notes; the note stays in view.
  const writesBefore = (await state()).writes.filter((w: { table?: string }) => w.table === 'item_notes').length;
  await page.getByLabel('Your review').fill('Still lovely.');
  await save.click();
  await expect.poll(async () => (await state()).items.find((i: { id: string }) => i.id === 'game-4').review).toBe('Still lovely.');
  expect((await state()).writes.filter((w: { table?: string }) => w.table === 'item_notes').length).toBe(writesBefore);

  // The note saves but the title doesn't: say so, keep the draft, and saving again works.
  await page.getByRole('button', { name: 'Open Firewatch' }).click();
  await box.fill('Second thought.');
  await page.getByLabel('Your review').fill('Even better.');
  await page.route(ITEMS, (route) => route.request().method() === 'PATCH' ? route.fulfill({ status: 500, json: { message: 'down' } }) : route.fallback());
  await save.click();
  await expect(page.getByText('Your changes are still here.')).toBeVisible();
  await expect(box).toHaveValue('Second thought.');
  await page.unroute(ITEMS);
  await save.click();
  await expect.poll(async () => (await state()).items.find((i: { id: string }) => i.id === 'game-4').review).toBe('Even better.');
  expect(await saved('game-4')).toBe('Second thought.');

  // Notes that can't load are locked, and other edits still save without touching them.
  await page.route(NOTES, (route) => route.request().method() === 'GET' ? route.fulfill({ status: 500, json: { message: 'down' } }) : route.fallback());
  await clearDeviceCopy(page);
  await page.reload();
  await page.getByRole('button', { name: 'Open Firewatch' }).click();
  await expect(page.getByText("Couldn't load your notes")).toBeVisible();
  await expect(box).not.toBeEditable();
  await page.getByLabel('Your review').fill('Third pass.');
  await save.click();
  await expect.poll(async () => (await state()).items.find((i: { id: string }) => i.id === 'game-4').review).toBe('Third pass.');
  expect(await saved('game-4')).toBe('Second thought.');
  // It unlocks by itself once they can be read, on the same page.
  await page.unroute(NOTES);
  await page.getByRole('button', { name: 'Open Firewatch' }).click();
  await expect(box).toHaveValue('Second thought.');
  await expect(box).toBeEditable();
  await page.keyboard.press('Escape');

  // Logging returns the items row, which has no note: the one on screen stays.
  await page.getByRole('button', { name: 'Open Beast of Reincarnation' }).click();
  await box.fill('Bring a torch.');
  await save.click();
  await expect.poll(() => saved('game-1')).toBe('Bring a torch.');
  await page.getByRole('button', { name: 'Open Beast of Reincarnation' }).click();
  await page.getByRole('button', { name: 'Log a session' }).click();
  await page.getByRole('button', { name: '1 h 30 min' }).click();
  await page.getByRole('button', { name: 'Log It' }).click();
  await expect.poll(async () => (await state()).diaryEntries.some((d: { item_id: string }) => d.item_id === 'game-1')).toBe(true);
  // The log closes itself once saved, and ignores Escape until then.
  await expect(page.getByRole('button', { name: 'Close log' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Open Beast of Reincarnation' }).click();
  await expect(box).toHaveValue('Bring a torch.');
  await page.keyboard.press('Escape');

  // The home page opens the same note.
  await page.goto('/');
  await page.getByRole('button', { name: /Beast of Reincarnation/ }).first().click();
  await expect(box).toHaveValue('Bring a torch.');
  await page.keyboard.press('Escape');

  // Backup and restore keep both notes; a restore that can't reach them deletes nothing.
  // A restore updates matching titles in place, so they keep their ids (and notes are still found by title).
  type FileItem = { id: string; title: string; notes?: string | null };
  type BackupFile = { format: string; version: number; items: FileItem[]; watch_sessions: { item_id: string }[] };
  const savedFor = async (title: string) => {
    const id = (await state()).items.find((i: { title: string }) => i.title === title)?.id;
    return id ? saved(id) : undefined;
  };
  const openAccount = async () => page.getByRole('button', { name: /account/i }).first().click();
  const exportFile = async (): Promise<BackupFile> => {
    await openAccount();
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export Backup' }).click();
    return JSON.parse(await readFile(await (await download).path(), 'utf8'));
  };
  // The stand-in server uses short ids like "game-4"; a backup file needs uuids, so swap some in.
  // They match no current id, so restore matches each title by media type and external id instead.
  const withUuids = (file: BackupFile): BackupFile => {
    const ids = new Map(file.items.map((i, n) => [i.id, `00000000-0000-4000-8000-${String(n + 1).padStart(12, '0')}`]));
    const uuid = (id: string) => ids.get(id) ?? id;
    return { ...file, items: file.items.map((i) => ({ ...i, id: uuid(i.id) })), watch_sessions: file.watch_sessions.map((s) => ({ ...s, item_id: uuid(s.item_id) })) };
  };
  const backup = await exportFile();
  expect(backup.format).toBe('backlog-backup');
  expect(backup.items.find((i) => i.title === 'Firewatch')?.notes).toBe('Second thought.');
  expect(backup.items.find((i) => i.title === 'Beast of Reincarnation')?.notes).toBe('Bring a torch.');
  expect(backup.items.some((i: object) => 'notes_loaded' in i || 'user_id' in i)).toBe(false);
  await page.route(NOTES, (route) => route.fulfill({ status: 500, json: { message: 'down' } }));
  const total = (await state()).items.length;
  const restore = async (file: BackupFile) => {
    await page.locator('input[type=file][accept*=json]').setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) });
    await page.getByRole('button', { name: 'Import', exact: true }).click();
  };
  await restore(withUuids(backup));
  await expect(page.getByText('nothing was changed')).toBeVisible();
  expect((await state()).items.length).toBe(total);
  expect(await saved('game-4')).toBe('Second thought.');
  await page.unroute(NOTES);
  const reloaded = page.waitForEvent('load');
  await restore(withUuids(backup));
  await reloaded;
  expect(await savedFor('Firewatch')).toBe('Second thought.');
  expect(await savedFor('Beast of Reincarnation')).toBe('Bring a torch.');
  expect((await state()).items.length).toBe(total);
  expect(await saved('game-4'), 'the title kept its id').toBe('Second thought.');
  expect((await state()).items.every((i: { notes: unknown }) => i.notes === null)).toBe(true);

  // A file from an older version has no notes: the ones already here stay.
  const current = await exportFile();
  const reloadedAgain = page.waitForEvent('load');
  await restore(withUuids({ ...current, items: current.items.map((i) => ({ ...i, notes: undefined })) }));
  await reloadedAgain;
  expect(await savedFor('Firewatch')).toBe('Second thought.');
  expect(await savedFor('Beast of Reincarnation')).toBe('Bring a torch.');

  // Clearing the box removes the note.
  await page.goto('/games');
  await page.getByRole('button', { name: 'Open Firewatch' }).click();
  await box.fill('');
  await save.click();
  await expect.poll(() => savedFor('Firewatch')).toBe(null);
});

test('a copy on this device is never taken for the saved note, and slow notes hold nothing up', async ({ page, request }) => {
  test.skip(!test.info().config.metadata.isolatedWatchHistory, 'Run with tests/support/watch-history.config.ts and synthetic accounts.');
  const box = page.getByLabel('Private notes');
  const never = () => new Promise<void>(() => {});
  const fromAnotherDevice = async (item_id: string, notes: string) =>
    expect((await request.post(`${API}/rest/v1/item_notes`, { data: { item_id, notes } })).status()).toBe(201);
  await signIn(page);
  await fromAnotherDevice('game-1', 'Old text.');
  await fromAnotherDevice('game-4', 'Old text.');

  // This device sees both notes and keeps its copies.
  await page.goto('/games');
  await page.getByRole('button', { name: 'Open Firewatch' }).click();
  await expect(box).toHaveValue('Old text.');
  await page.goto('/');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('backlog:cache:upnext:2') ?? '')).toContain('Old text.');
  expect(await page.evaluate(() => localStorage.getItem('backlog:cache:upnext:2'))).not.toContain('notes_loaded');

  // They change elsewhere. With only the copies to draw from, opening a title still finds the new text.
  await fromAnotherDevice('game-1', 'Newer text.');
  await fromAnotherDevice('game-4', 'Newer text.');
  await page.route(ITEMS, (route) => route.request().method() === 'GET' ? never() : route.fallback());
  await page.goto('/');
  await page.getByRole('button', { name: /Beast of Reincarnation/ }).first().click();
  await expect(box).toHaveValue('Newer text.');
  await expect(box).toBeEditable();
  await page.goto('/games');
  await page.getByRole('button', { name: 'Open Firewatch' }).click();
  await expect(box).toHaveValue('Newer text.');
  await expect(box).toBeEditable();

  // When the note can't be reached, the last-known text shows, locked.
  await page.route(NOTES, (route) => route.request().method() === 'GET' ? route.abort() : route.fallback());
  await page.goto('/games');
  await page.getByRole('button', { name: 'Open Firewatch' }).click();
  await expect(box).toHaveValue('Old text.');
  await expect(box).not.toBeEditable();

  // Notes that never answer: a device with no copy still gets its library, and the box says why it's locked.
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await page.route(NOTES, (route) => route.request().method() === 'GET' ? never() : route.fallback());
  await clearDeviceCopy(page);
  await page.goto('/games');
  await page.getByRole('button', { name: 'Open Firewatch' }).click({ timeout: 9_000 });
  await expect(page.getByText("Couldn't load your notes")).toBeVisible({ timeout: 15_000 });
  await expect(box).not.toBeEditable();
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});
