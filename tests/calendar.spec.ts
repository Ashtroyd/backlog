import { expect, test, type Page } from '@playwright/test';

const pad = (n: number) => String(n).padStart(2, '0');
const at = (days: number, hour = 21) => { const d = new Date(); d.setDate(d.getDate() + days); d.setHours(hour, 0, 0, 0); return d; };
const day = (days: number) => { const d = at(days); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const release = (type: string, externalId: string, extra: object) =>
  ({ type, externalId, at: null, date: null, vague: null, vagueFrom: null, season: null, episode: null, premiere: false, finale: false, region: null, ...extra });

async function logIn(page: Page) {
  await page.addInitScript(() => localStorage.setItem('backlog:tourSeen', 'true'));
  await page.goto('/');
  await expect(page.locator('.boot-signed-out')).toHaveCount(0);
  await page.getByRole('textbox', { name: /email/i }).fill('reviewer@example.test');
  await page.getByLabel('Password', { exact: true }).fill('review-only');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Calendar' }).first()).toBeVisible();
}

test('the calendar shows what is coming, filters, switches to a month and survives a source going down', async ({ page }) => {
  test.skip(!test.info().config.metadata.isolatedWatchHistory, 'Run with tests/support/watch-history.config.ts and synthetic accounts.');
  const asked: string[] = [];
  let down: string[] = ['game'];
  await page.route('**/api/releases?**', async (route) => {
    const q = new URL(route.request().url()).searchParams;
    const type = q.get('type')!;
    const ids = q.get('ids')!.split(',');
    asked.push(...ids.map((id) => `${type}:${id}`));
    if (down.includes(type)) return route.fulfill({ status: 500, body: '{}' });
    const releases = {
      series: [
        release('series', '1', { date: day(1), season: 2, episode: 1, premiere: true }),
        release('series', '1', { date: day(1), season: 2, episode: 2, finale: true }),
        release('series', '1', { date: day(80), season: 3, episode: 1, premiere: true }),
      ],
      anime: [release('anime', '21', { at: at(1).toISOString(), episode: 1200 })],
      movie: [release('movie', 'tt0000007', { date: day(3), region: 'US' })],
      game: [release('game', '7', { vague: 'Q3 2099', vagueFrom: '2099-07-01' })],
    }[type];
    await route.fulfill({ json: { releases, failed: [] } });
  });
  await logIn(page);
  await page.getByRole('link', { name: 'Calendar' }).first().click();
  await expect(page.getByRole('heading', { name: 'Calendar', exact: true })).toBeVisible();

  const tomorrow = page.getByRole('region', { name: 'Tomorrow' });
  await expect(tomorrow.getByRole('listitem')).toHaveCount(2);
  await expect(tomorrow.getByRole('listitem').first()).toContainText('One Piece');
  await expect(tomorrow.getByRole('listitem').first()).toContainText('Episode 1200');
  await expect(tomorrow.getByRole('listitem').first().locator('time')).toHaveText(/9:00|21:00/);
  await expect(tomorrow.getByRole('listitem').last()).toContainText('S2 E1–2');
  await expect(tomorrow.getByText('Full season')).toBeVisible();
  await expect(page.getByText('US date')).toBeVisible();

  // Finished and long-released titles are never looked up.
  expect(asked).toContain('movie:tt0000007');
  expect(asked).not.toContain('game:4');
  expect(asked).not.toContain('game:1');

  // One source down: the rest shows, and trying again fills the gap.
  await expect(page.getByText(/Couldn’t check 1 title/)).toBeVisible();
  down = [];
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('Expected Q3 2099')).toBeVisible();
  await expect(page.getByText(/Couldn’t check/)).toHaveCount(0);

  // Far-off dates wait behind a button.
  await expect(page.getByText('S3 E1')).toHaveCount(0);
  await page.getByRole('button', { name: 'Show later releases' }).click();
  await expect(page.getByText('S3 E1')).toBeVisible();

  await page.getByRole('button', { name: 'Movies', exact: true }).click();
  await expect(page.getByText('Future Film')).toBeVisible();
  await expect(page.getByText('One Piece')).toHaveCount(0);
  await page.getByRole('button', { name: 'All', exact: true }).click();

  // The month grid, on the month tomorrow falls in.
  await page.getByRole('button', { name: 'Month', exact: true }).click();
  if (day(1).slice(0, 7) !== day(0).slice(0, 7)) await page.getByRole('button', { name: 'Next month' }).click();
  await page.getByRole('button', { name: /Tomorrow.*2 releases/ }).click();
  await expect(page.getByRole('button', { name: 'Show the whole month' })).toBeVisible();
  await expect(page.getByText('Episode 1200')).toBeVisible();

  // The saved copy draws straight away next time, and a row opens its title.
  const before = asked.length;
  await page.reload();
  await expect(page.getByText('Episode 1200')).toBeVisible();
  expect(asked.length).toBe(before);
  await page.getByRole('link', { name: /Future Film/ }).click();
  await expect(page).toHaveURL(/\/movies/);
  await expect(page.getByRole('dialog')).toContainText('Future Film');
});
