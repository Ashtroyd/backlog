import { expect, test } from '@playwright/test';

type Item = { media_type: string; external_id: string; status: string; progress: number | null; rating: number | null; started_at: string | null; completed_at: string | null };

test('import an AniList list and a Trakt-style CSV', async ({ page, request }) => {
  test.skip(!test.info().config.metadata.isolatedWatchHistory, 'Run with tests/support/watch-history.config.ts and synthetic accounts.');
  const api = 'http://127.0.0.1:3101';
  const item = async (type: string, id: string): Promise<Item> =>
    (await (await request.get(`${api}/__review/state`)).json()).items.find((i: Item) => i.media_type === type && i.external_id === id);

  await page.addInitScript(() => localStorage.setItem('backlog:tourSeen', 'true'));
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await expect(page.locator('.boot-signed-out')).toHaveCount(0);
  await page.getByRole('textbox', { name: /email/i }).fill('reviewer@example.test');
  await page.getByLabel('Password', { exact: true }).fill('review-only');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page.getByRole('button', { name: /Account & Settings/ })).toBeVisible();

  const openImport = async (path: string) => {
    await page.goto(path);
    await page.getByRole('button', { name: 'View options' }).first().click();
    await page.getByRole('menuitem', { name: 'Import…' }).click();
    return page.getByRole('dialog');
  };

  // AniList: a missing user explains itself; a real list maps to MAL ids,
  // skips what's already there and flags entries without a MAL link.
  let dialog = await openImport('/anime');
  await dialog.getByRole('radio', { name: 'AniList' }).click();
  await expect(dialog.getByRole('heading', { name: 'Import from AniList' })).toBeVisible();
  await dialog.getByLabel('AniList username').fill('nobody');
  await dialog.getByRole('button', { name: 'Fetch' }).click();
  await expect(dialog.getByText("Couldn't find that AniList user, or their list isn't public.")).toBeVisible();
  await dialog.getByLabel('AniList username').fill('reviewer');
  await dialog.getByRole('button', { name: 'Fetch' }).click();
  await expect(dialog.getByText('Watching · 5/12 episodes')).toBeVisible();
  await expect(dialog.getByText('Completed · 12/12 episodes · 4.5★')).toBeVisible();
  await expect(dialog.getByRole('listitem').filter({ hasText: 'One Piece' })).toContainText('Already in your library');
  await expect(dialog.getByRole('listitem').filter({ hasText: 'AniList Only Short' })).toContainText('No match found');
  await expect(dialog.getByText('2 selected')).toBeVisible();
  await dialog.getByRole('button', { name: 'Import 2' }).click();
  await expect(page.getByText('Imported 2 titles.')).toBeVisible();
  expect(await item('anime', '57334')).toMatchObject({ status: 'in_progress', progress: 5, started_at: '2026-11-02' });
  expect(await item('anime', '47917')).toMatchObject({ status: 'completed', progress: 12, rating: 4.5, completed_at: expect.stringMatching(/^2024-12-31/) });

  // CSV: episode rows fold into one show, a film routes to Movies, and an
  // unmatched title stays unchecked. Rows without a status take the picker.
  dialog = await openImport('/series');
  await dialog.getByRole('radio', { name: 'Other (CSV)' }).click();
  await dialog.getByLabel('CSV file').setInputFiles({
    name: 'trakt.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from([
      'type,title,year,rating,watched_at',
      'show,Severance,2022,9,2022-03-01T20:00:00Z',
      'episode,Severance,2022,,2022-04-08T20:00:00Z',
      'movie,Dune,2021,8,2021-10-22T20:00:00Z',
      'show,Nowhere Show,,,',
    ].join('\n')),
  });
  await expect(dialog.getByText('2022-04-08 · 2 episodes logged · 4.5★')).toBeVisible();
  await expect(dialog.getByText('Film · 2021-10-22 · 4★')).toBeVisible();
  await expect(dialog.getByRole('listitem').filter({ hasText: 'Nowhere Show' })).toContainText('No match found');
  await dialog.getByLabel('Titles without a status').selectOption('in_progress');
  await dialog.getByRole('button', { name: 'Import 2' }).click();
  await expect(page.getByText('Imported 2 titles.')).toBeVisible();
  expect(await item('series', '95396')).toMatchObject({ status: 'in_progress', rating: 4.5, started_at: '2022-04-08', completed_at: null });
  expect(await item('movie', '438631')).toMatchObject({ status: 'in_progress', rating: 4 });
});
