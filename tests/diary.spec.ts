import { expect, test } from '@playwright/test';

const today = () => new Date().toISOString().slice(0, 10);

test('log a film and a game session, see them in the diary, delete an entry', async ({ page, request }) => {
  test.skip(!test.info().config.metadata.isolatedWatchHistory, 'Run with tests/support/watch-history.config.ts and synthetic accounts.');
  const state = async () => (await (await request.get('http://127.0.0.1:3101/__review/state')).json());
  const item = async (id: string) => (await state()).items.find((i: { id: string }) => i.id === id);
  await page.addInitScript(() => localStorage.setItem('backlog:tourSeen', 'true'));
  await page.goto('/');
  await expect(page.locator('.boot-signed-out')).toHaveCount(0);
  await page.getByRole('textbox', { name: /email/i }).fill('reviewer@example.test');
  await page.getByLabel('Password', { exact: true }).fill('review-only');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Diary' }).first()).toBeVisible();

  // A first watch of a film finishes it, with a rating and a note.
  await page.goto('/movies');
  await page.getByRole('button', { name: 'Open Review Film' }).click();
  await page.getByRole('button', { name: 'Log Watch' }).click();
  await expect(page.getByRole('heading', { name: 'Log a watch' })).toBeVisible();
  await page.getByLabel('4 stars').last().click();
  await page.getByPlaceholder('A line about this watch…').fill('Big screen.');
  await page.getByRole('button', { name: 'Log It' }).click();
  await expect(page.getByRole('heading', { name: 'Log a watch' })).toHaveCount(0);
  await expect.poll(async () => (await item('movie-1')).status).toBe('completed');
  expect((await item('movie-1')).rating).toBe(4);
  await page.keyboard.press('Escape');

  // A 90-minute session adds to hours played.
  await page.goto('/games');
  await page.getByRole('button', { name: 'Open Beast of Reincarnation' }).click();
  const before = (await item('game-1')).hours_played ?? 0;
  await page.getByRole('button', { name: 'Log a session' }).click();
  await page.getByRole('button', { name: '1 h 30 min' }).click();
  await page.getByRole('button', { name: 'Log It' }).click();
  await expect.poll(async () => (await item('game-1')).hours_played).toBe(before + 1.5);
  await expect(page.getByLabel('Hours played')).toHaveValue(String(before + 1.5));
  await page.keyboard.press('Escape');

  // Both show in the diary on today's date; deleting one leaves the library alone.
  await page.goto('/diary');
  await expect(page.getByRole('heading', { name: 'Diary', exact: true })).toBeVisible();
  const day = page.locator('section', { has: page.getByRole('heading', { level: 2 }) }).first();
  await expect(day.getByText('Review Film')).toBeVisible();
  await expect(day.getByText('Big screen.')).toBeVisible();
  await expect(day.getByText('Played · Game · 1 h 30 min')).toBeVisible();
  await page.getByRole('button', { name: 'Delete this entry for Beast of Reincarnation' }).click();
  await expect(page.getByText('Played · Game · 1 h 30 min')).toHaveCount(0);
  await expect.poll(async () => (await state()).diaryEntries.length).toBe(1);
  expect((await item('game-1')).hours_played).toBe(before + 1.5);
  expect((await state()).diaryEntries[0].logged_on).toBe(today());
});
