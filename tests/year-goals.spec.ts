import { expect, test } from '@playwright/test';

type Row = { status: string; completed_at: string | null; media_type: string };

test('set goals on Up Next, clear one, and read a year in Backlog', async ({ page, request }) => {
  test.skip(!test.info().config.metadata.isolatedWatchHistory, 'Run with tests/support/watch-history.config.ts and synthetic accounts.');
  const state = async () => (await (await request.get('http://127.0.0.1:3101/__review/state')).json());
  // Seeds last year; this year's numbers depend on what earlier specs logged.
  const { year: lastYear } = await (await request.post('http://127.0.0.1:3101/__review/seed-year')).json();
  const year = lastYear + 1;
  const finishedThisYear = (await state()).items.filter((i: Row) => i.status === 'completed' && i.completed_at?.startsWith(`${year}-`));
  const all = finishedThisYear.length;
  const games = finishedThisYear.filter((i: Row) => i.media_type === 'game').length;

  await page.addInitScript(() => localStorage.setItem('backlog:tourSeen', 'true'));
  await page.goto('/');
  await expect(page.locator('.boot-signed-out')).toHaveCount(0);
  await page.getByRole('textbox', { name: /email/i }).fill('reviewer@example.test');
  await page.getByLabel('Password', { exact: true }).fill('review-only');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();

  await page.getByRole('button', { name: `Set a ${year} goal` }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('Everything target').fill('12');
  await sheet.getByLabel('Games target').fill('4');
  await sheet.getByRole('button', { name: 'Save Goals' }).click();
  await expect(sheet).toHaveCount(0);
  const thisYearGoals = async () => (await state()).goals.filter((g: { year: number }) => g.year === year)
    .map((g: { scope: string; target: number }) => `${g.scope}:${g.target}`).sort();
  await expect.poll(thisYearGoals).toEqual(['all:12', 'game:4']);

  const card = page.getByRole('region', { name: `${year} goals` });
  await expect(card.getByText(`${all} of 12 titles`)).toBeVisible();
  await expect(card.getByText(`${games} of 4 games`)).toBeVisible();
  await expect(card.getByRole('progressbar', { name: 'Games goal' })).toHaveAttribute('aria-valuenow', String(games));

  // Clearing a target deletes that goal only.
  await card.getByRole('button', { name: 'Edit' }).click();
  await page.getByRole('dialog').getByLabel('Games target').fill('');
  await page.getByRole('dialog').getByRole('button', { name: 'Save Goals' }).click();
  await expect.poll(thisYearGoals).toEqual(['all:12']);
  await expect(card.getByText(`${games} of 4 games`)).toHaveCount(0);

  await card.getByRole('link', { name: 'Your year' }).click();
  await expect(page.getByRole('heading', { level: 1, name: `Your ${year} in Backlog` })).toBeVisible();
  await page.getByRole('combobox', { name: 'Year', exact: true }).selectOption(String(lastYear));
  await expect(page.getByRole('heading', { level: 1, name: `Your ${lastYear} in Backlog` })).toBeVisible();
  await expect(page.getByRole('heading', { name: '5 titles finished.' })).toBeVisible();
  await expect(page.getByText('You rated them 4.4/5 on average.')).toBeVisible();
  const numbers = page.getByRole('region', { name: 'The year in numbers' });
  // 4.5h of sessions sit inside the finished game's total (8h or more), so it counts once.
  const finishedHours = (await state()).items.find((i: { id: string }) => i.id === 'game-1').hours_played;
  await expect(numbers.getByText(String(finishedHours), { exact: true })).toBeVisible();
  await expect(numbers.getByText('On games you finished')).toBeVisible();
  const played = page.getByRole('region', { name: 'Time played' });
  await expect(played.getByText('4 h 30 min across 1 game, from your diary.')).toBeVisible();
  await expect(played.getByRole('listitem').filter({ hasText: 'Beast of Reincarnation' })).toBeVisible();
  await expect(page.getByText('March was your busiest month, with 3 finishes.')).toBeVisible();
  await expect(page.getByRole('table', { name: `Titles finished each month of ${lastYear}` }).getByRole('row', { name: 'March 3' })).toHaveCount(1);
  await expect(page.getByText('Goal pace 1/mo')).toBeVisible();
  await expect(page.getByText('Finished 5 of 12')).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: 'Night Train' }).first()).toBeVisible();
  await expect(page.getByText('3 things logged')).toBeVisible();
  await expect(page.getByText('Mystery', { exact: true })).toBeVisible();
});
