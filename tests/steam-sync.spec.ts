import { expect, test } from '@playwright/test';

type Entry = { item_id: string; minutes: number; note: string | null; is_rewatch: boolean };

test('link Steam, catch up two weeks, match by title, add and import games, auto-sync, auto-pause, handle private, unlink', async ({ page, request }) => {
  test.skip(!test.info().config.metadata.isolatedWatchHistory, 'Run with tests/support/watch-history.config.ts and synthetic accounts.');
  const api = 'http://127.0.0.1:3101';
  const state = async () => (await (await request.get(`${api}/__review/state`)).json());
  const steamEntries = async () => (await state()).diaryEntries.filter((e: Entry) => e.note === 'Synced from Steam');

  await page.addInitScript(() => localStorage.setItem('backlog:tourSeen', 'true'));
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await expect(page.locator('.boot-signed-out')).toHaveCount(0);
  await page.getByRole('textbox', { name: /email/i }).fill('reviewer@example.test');
  await page.getByLabel('Password', { exact: true }).fill('review-only');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();

  // Link from the account sheet. The first sync only records totals.
  await page.getByRole('button', { name: /Account & Settings/ }).click();
  await page.getByRole('button', { name: 'Steam Playtime Sync' }).click();
  const sheet = page.getByRole('dialog').filter({ has: page.getByRole('heading', { name: 'Steam', exact: true }) });
  await sheet.getByPlaceholder('Profile URL, custom name, or Steam ID').fill('https://steamcommunity.com/id/nobody/');
  await sheet.getByRole('button', { name: 'Link Steam', exact: true }).click();
  await expect(sheet.getByRole('alert')).toHaveText("Couldn't find that Steam profile.");
  await sheet.getByPlaceholder('Profile URL, custom name, or Steam ID').fill('https://steamcommunity.com/id/reviewer/');
  await sheet.getByRole('button', { name: 'Link Steam', exact: true }).click();
  await expect(sheet.getByText('Review Player')).toBeVisible();
  await expect(sheet.getByText(/^Synced (just now|1 min ago)$/)).toBeVisible();
  // Linking logs only the last two weeks, and lifts hours to Steam's totals,
  // including a game added from IMDb (matched by title).
  await expect(page.getByText('Steam linked. Logged 1h of Hollow Knight from the last two weeks.')).toBeVisible();
  expect((await state()).steamPlaytime).toHaveLength(5);
  expect((await steamEntries()).map((e: Entry) => [e.item_id, e.minutes])).toEqual([['game-6', 60]]);
  const knight = (await state()).items.find((i: { id: string }) => i.id === 'game-6');
  expect([knight.status, knight.hours_played]).toEqual(['in_progress', 20]);
  await sheet.getByRole('button', { name: 'Close Steam' }).click();

  // Hades was played lately and isn't in the library; Portal 2 was months ago.
  const card = page.getByRole('region', { name: 'Playing on Steam' });
  await expect(card.getByText('Hades')).toBeVisible();
  await expect(card.getByText('Portal 2')).toHaveCount(0);
  await card.getByRole('button', { name: 'Add Hades' }).click();
  await expect(card).toHaveCount(0);
  const hades = (await state()).items.find((i: { external_id: string }) => i.external_id === '1145360');
  expect([hades.status, hades.hours_played]).toEqual(['in_progress', 10]);

  // Play some more, then come back later: the app syncs on open.
  await request.post(`${api}/__review/steam-play`, { data: { appid: 5, minutes: 95 } });
  await request.post(`${api}/__review/steam-play`, { data: { appid: 1145360, minutes: 30 } });
  await request.post(`${api}/__review/steam-rewind`);
  await page.reload();
  await expect(page.getByText('Steam: logged 2h 5m across 2 games')).toBeVisible({ timeout: 15_000 });
  const entries = await steamEntries();
  expect(entries.map((e: Entry) => e.minutes).sort((a: number, b: number) => a - b)).toEqual([30, 60, 95]);
  const items = (await state()).items;
  const mark = items.find((i: { id: string }) => i.id === 'game-5');
  expect([mark.status, mark.hours_played]).toEqual(['in_progress', 1.6]);
  expect(items.find((i: { external_id: string }) => i.external_id === '1145360').hours_played).toBe(10.5);

  // Import the rest of the library: only Portal 2 is left, played long ago.
  await request.post(`${api}/__review/steam-rewind`);
  await page.getByRole('button', { name: /Account & Settings/ }).click();
  await page.getByRole('button', { name: 'Steam Playtime Sync' }).click();
  await sheet.getByRole('button', { name: 'See What’s New' }).click();
  const importer = sheet.getByRole('group', { name: 'Import your Steam library' });
  await expect(importer).toContainText('1 game isn’t in Backlog yet: 0 played this month (to Playing), 1 played before (to Paused), 0 never played (to Backlog).');
  await importer.getByRole('button', { name: 'Add Played Games (1)' }).click();
  await expect(page.getByText('Added 1 game from Steam.')).toBeVisible();
  const portal = (await state()).items.find((i: { external_id: string }) => i.external_id === '620');
  expect([portal.title, portal.status, portal.hours_played]).toEqual(['Portal 2', 'on_hold', 15]);
  await sheet.getByRole('button', { name: 'See What’s New' }).click();
  await expect(importer).toContainText('Every game you own on Steam is already in Backlog.');

  // Nothing new: a second sync logs nothing.
  await sheet.getByRole('button', { name: 'Sync Now' }).click();
  await expect(page.getByText('Up to date. Nothing new played.')).toBeVisible();
  expect(await steamEntries()).toHaveLength(3);

  // Auto-pause: a Playing game idle for 20 days stays at "1 month", pauses at "2 weeks",
  // and comes back to Playing when it's played again.
  const pause = sheet.getByRole('radiogroup', { name: 'Pause games I stop playing' });
  await expect(pause.getByRole('radio', { name: '1 month' })).toHaveAttribute('aria-checked', 'true');
  await request.post(`${api}/__review/steam-idle`, { data: { appid: 1, itemId: 'game-1', days: 20 } });
  await request.post(`${api}/__review/steam-rewind`);
  await sheet.getByRole('button', { name: 'Sync Now' }).click();
  // The rewind put the last sync 4 hours back; wait until this one lands.
  await expect.poll(async () => Date.now() - Date.parse((await state()).steamLinks[0].last_synced_at)).toBeLessThan(60_000);
  const beast = async () => (await state()).items.find((i: { id: string }) => i.id === 'game-1');
  expect((await beast()).status).toBe('in_progress');
  await pause.getByRole('radio', { name: '2 weeks' }).click();
  await expect.poll(async () => (await state()).steamLinks[0].pause_after_days).toBe(14);
  await request.post(`${api}/__review/steam-rewind`);
  await sheet.getByRole('button', { name: 'Sync Now' }).click();
  await expect(page.getByText('Steam: paused Beast of Reincarnation (not played in 2 weeks)')).toBeVisible();
  expect((await beast()).status).toBe('on_hold');
  await request.post(`${api}/__review/steam-play`, { data: { appid: 1, minutes: 20 } });
  await request.post(`${api}/__review/steam-rewind`);
  await sheet.getByRole('button', { name: 'Sync Now' }).click();
  await expect(page.getByText('Steam: logged 20m of Beast of Reincarnation; Beast of Reincarnation back to Playing')).toBeVisible();
  expect((await beast()).status).toBe('in_progress');
  expect(await steamEntries()).toHaveLength(4);

  // What was just played moves to the front, without a reload: on Up Next…
  const opened = (scope: typeof sheet | typeof page) => scope.getByRole('button', { name: /^Open / })
    .evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')!.slice(5)));
  await expect.poll(async () => (await opened(page))[0]).toBe('Beast of Reincarnation');
  await sheet.getByRole('button', { name: 'Close Steam' }).click();
  // …and in the Games library, where it's the default order.
  await page.goto('/games');
  await expect.poll(async () => (await opened(page))[0]).toBe('Beast of Reincarnation');
  await request.post(`${api}/__review/steam-play`, { data: { appid: 367520, minutes: 45 } });
  await request.post(`${api}/__review/steam-rewind`);
  await page.getByRole('button', { name: /Account & Settings/ }).click();
  await page.getByRole('button', { name: 'Steam Playtime Sync' }).click();
  await sheet.getByRole('button', { name: 'Sync Now' }).click();
  await expect(page.getByText('Steam: logged 45m of Hollow Knight')).toBeVisible();
  await expect.poll(async () => (await opened(page)).slice(0, 2)).toEqual(['Hollow Knight', 'Beast of Reincarnation']);
  const portalThisYear = new Date(Date.now() - 200 * 86400_000).getUTCFullYear() === new Date().getUTCFullYear();
  await page.goto('/games?sort=title');
  await expect.poll(async () => (await opened(page))[0]).toBe('3DMark');
  // Synced sessions count towards the month and the year, on the page and the card.
  await page.goto('/recap');
  const played = page.getByRole('region', { name: 'Time played' });
  for (const title of ['Hollow Knight', 'Beast of Reincarnation']) {
    await expect(played.getByRole('listitem').filter({ hasText: title })).toBeVisible();
  }
  await expect(page.getByRole('img', { name: /played across \d games?\. Most played: / })).toBeVisible();
  await page.goto('/year');
  await expect(played.getByRole('listitem').filter({ hasText: 'Hollow Knight' })).toBeVisible();
  // Portal 2 was last played before any sync: all-time hours, not this period's.
  await expect(played.getByText(/Portal 2/)).toHaveCount(portalThisYear ? 1 : 0);

  await page.goto('/games');
  await page.getByRole('button', { name: /Account & Settings/ }).click();
  await page.getByRole('button', { name: 'Steam Playtime Sync' }).click();

  // Private profile: say how to fix it.
  await request.post(`${api}/__review/steam-private`, { data: { private: true } });
  await request.post(`${api}/__review/steam-rewind`);
  await sheet.getByRole('button', { name: 'Sync Now' }).click();
  await expect(sheet.getByRole('alert')).toContainText('game details are private');
  await expect(sheet.getByText(/set “Game details” to Public/)).toBeVisible();

  await sheet.getByRole('button', { name: 'Unlink Steam' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Unlink', exact: true }).click();
  await expect(sheet.getByRole('button', { name: 'Link Steam', exact: true })).toBeVisible();
  const after = await state();
  expect([after.steamLinks.length, after.steamPlaytime.length], JSON.stringify({ links: after.steamLinks, playtime: after.steamPlaytime.length })).toEqual([0, 0]);
  expect(await steamEntries()).toHaveLength(5);
});
