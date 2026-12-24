import { expect, test } from '@playwright/test';

test('rate episodes and a season, add a note, clear a rating, and keep them after reload', async ({ page, request }) => {
  test.skip(!test.info().config.metadata.isolatedWatchHistory, 'Run with tests/support/watch-history.config.ts and synthetic accounts.');
  const ratings = async () => (await (await request.get('http://127.0.0.1:3101/__review/state')).json()).episodeRatings;
  const find = async (kind: string, key: number) => (await ratings()).find((r: { kind: string; key: number }) => r.kind === kind && r.key === key);
  await page.addInitScript(() => localStorage.setItem('backlog:tourSeen', 'true'));
  await page.goto('/');
  await expect(page.locator('.boot-signed-out')).toHaveCount(0);
  await page.getByRole('textbox', { name: /email/i }).fill('reviewer@example.test');
  await page.getByLabel('Password', { exact: true }).fill('review-only');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Diary' }).first()).toBeVisible();

  await page.goto('/series');
  await page.getByRole('button', { name: 'Open Review Series' }).click();
  const section = page.getByRole('region', { name: 'Episodes & seasons' });
  await section.scrollIntoViewIfNeeded();
  await expect(section.getByRole('button', { name: /^Season 1/ })).toHaveAttribute('aria-expanded', 'true');

  await section.getByRole('radiogroup', { name: 'Rating for S1 E2' }).getByLabel('4 stars').click();
  await expect.poll(async () => (await find('episode', 2))?.rating).toBe(4);
  await expect(section.getByText('1 rated · average 4.0 · favourite S1 E2 “Chapter 2”')).toBeVisible();

  await section.getByRole('radiogroup', { name: 'Rating for Season 1 overall' }).getByLabel('3.5 stars').click();
  await expect.poll(async () => (await find('season', 1))?.rating).toBe(3.5);

  await section.getByRole('button', { name: 'Add a note for S1 E3' }).click();
  await section.getByLabel('Note for S1 E3', { exact: true }).fill('The twist lands.');
  await section.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(async () => (await find('episode', 3))?.note).toBe('The twist lands.');
  await expect(section.getByText('The twist lands.')).toBeVisible();

  // Tapping the current rating clears it; with no note the row goes.
  await section.getByRole('radiogroup', { name: 'Rating for S1 E2' }).getByLabel('4 stars').click();
  await expect.poll(async () => await find('episode', 2)).toBeUndefined();

  await page.reload();
  await page.getByRole('button', { name: 'Open Review Series' }).click();
  const again = page.getByRole('region', { name: 'Episodes & seasons' });
  await again.scrollIntoViewIfNeeded();
  await expect(again.getByRole('radiogroup', { name: 'Rating for Season 1 overall' }).getByRole('radio', { name: '3.5 stars' })).toHaveAttribute('aria-checked', 'true');
  await expect(again.getByText('The twist lands.')).toBeVisible();
});
