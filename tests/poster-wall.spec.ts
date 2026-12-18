import { expect, test } from '@playwright/test';

test('profile poster wall filters, sorts and opens a title', async ({ page, request }) => {
  test.skip(!test.info().config.metadata.isolatedWatchHistory, 'Run with tests/support/watch-history.config.ts and synthetic accounts.');
  // A finished film, so the wall has more than one type to filter by.
  const api = 'http://127.0.0.1:3101';
  const { items } = await (await request.get(`${api}/__review/state`)).json();
  if (!items.some((i: { id: string }) => i.id === 'wall-film'))
    await request.post(`${api}/rest/v1/items`, { data: { id: 'wall-film', user_id: items[0].user_id, media_type: 'movie', external_id: 'wall-film', title: 'Wall Film', status: 'completed', rating: 3, completed_at: '2026-01-05T20:00:00+00:00' } });
  await page.addInitScript(() => localStorage.setItem('backlog:tourSeen', 'true'));
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await expect(page.locator('.boot-signed-out')).toHaveCount(0);
  await page.getByRole('textbox', { name: /email/i }).fill('reviewer@example.test');
  await page.getByLabel('Password', { exact: true }).fill('review-only');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page.getByRole('button', { name: /Account & Settings/ })).toBeVisible();

  await page.goto('/profile');
  const wall = page.getByRole('region', { name: 'Your wall' });
  await expect(wall.getByRole('link', { name: 'Firewatch, rated 5 of 5' })).toBeVisible();
  const posters = wall.getByRole('listitem');
  const finished = Number((await wall.getByText(/^\d+ finished$/).textContent())!.split(' ')[0]);
  await expect(posters).toHaveCount(Math.min(finished, 32));

  // Top rated leads with a five-star title.
  await wall.getByRole('radio', { name: 'Top rated' }).click();
  await expect(posters.first().getByRole('link')).toHaveAccessibleName(/rated 5 of 5$/);

  // Filtering to games shows exactly the games count.
  const games = wall.getByRole('radio', { name: /^Games \d+$/ });
  const gameCount = Number((await games.textContent())!.replace(/\D+/g, ''));
  await games.click();
  await expect(posters).toHaveCount(Math.min(gameCount, 32));
  await expect(wall.getByRole('link', { name: 'Firewatch, rated 5 of 5' })).toBeVisible();

  // A poster opens the title in the library.
  await wall.getByRole('link', { name: 'Firewatch, rated 5 of 5' }).click();
  await expect(page).toHaveURL(/\/games\?item=game-4$/);
  await expect(page.getByRole('dialog').getByRole('heading', { name: 'Firewatch' })).toBeVisible();
});
