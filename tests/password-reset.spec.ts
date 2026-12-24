import { expect, test, type Page } from '@playwright/test';

const state = 'http://127.0.0.1:3101/__review/state';
const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
const token = () => `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ sub: '11111111-1111-4111-8111-111111111111', exp: Math.floor(Date.now() / 1000) + 3600 })}.review`;
const recoveryLink = () => `/#access_token=${token()}&expires_in=3600&refresh_token=review-only&token_type=bearer&type=recovery`;
const choose = (page: Page) => page.getByRole('heading', { name: 'Choose a new password' });
const calls = async (page: Page) => (await (await page.request.get(state)).json()).authCalls as Record<string, string>[];

test.beforeEach(async ({ page }) => {
  test.skip(!test.info().config.metadata.isolatedWatchHistory, 'Run with tests/support/watch-history.config.ts and synthetic accounts.');
  await page.addInitScript(() => localStorage.setItem('backlog:tourSeen', 'true'));
});

async function open(page: Page, path = '/') {
  await page.goto(path);
  await expect(page.locator('.boot-signed-out')).toHaveCount(0);
}

test('forgot password sends a link, says the same to everyone, and explains a refusal', async ({ page }) => {
  await open(page);
  const email = page.getByRole('textbox', { name: /email/i });
  await email.fill('nobody@example.test');
  await page.getByRole('button', { name: 'Forgot password?' }).click();
  await expect(page.getByRole('heading', { name: 'Reset your password' })).toBeVisible();
  await expect(email).toHaveValue('nobody@example.test');
  await expect(email).toBeFocused();
  await expect(page.getByLabel('Password', { exact: true })).toHaveCount(0);

  const send = page.getByRole('button', { name: 'Send reset link' });
  await email.fill('limited@example.test');
  await send.click();
  await expect(page.getByText('Too many tries. Wait a while and try again.')).toBeVisible();
  await email.fill('refused@example.test');
  await send.click();
  await expect(page.getByText("Couldn't send the email.")).toBeVisible();
  await expect(page.getByText(/RAW/)).toHaveCount(0);

  await email.fill('nobody@example.test');
  await send.click();
  await expect(page.getByRole('status').getByText("If there's an account for that email, a reset link is on its way. Check spam too.")).toBeVisible();
  expect((await calls(page)).findLast((c) => c.call === 'recover')).toEqual({ call: 'recover', email: 'nobody@example.test', redirectTo: 'http://localhost:3102' });

  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  await expect(email).toHaveValue('nobody@example.test');
});

test('a reset link asks for a new password before the app, even after a reload', async ({ page }) => {
  const hydration: string[] = [];
  page.on('console', (m) => { if (/hydrat|did not match/i.test(m.text())) hydration.push(m.text()); });
  await page.goto(recoveryLink());
  await expect(choose(page)).toBeVisible();
  await expect.poll(() => page.url()).not.toContain('access_token');
  await page.reload();
  await expect(choose(page)).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Main' })).toHaveCount(0);

  const field = page.getByLabel('New password', { exact: true });
  const save = page.getByRole('button', { name: 'Save Password' });
  await expect(field).toHaveAttribute('autocomplete', 'new-password');
  await field.fill('short');
  await save.click();
  await expect(choose(page)).toBeVisible();
  await field.fill('review-only');
  await save.click();
  await expect(page.getByText("That's already your password.")).toBeVisible();
  await field.fill('password');
  await save.click();
  await expect(page.getByText('That password is too easy to guess.')).toBeVisible();
  await page.getByRole('button', { name: 'Show new password' }).click();
  await expect(field).toHaveAttribute('type', 'text');

  await field.fill('saltmarsh-lantern');
  await page.route('**/auth/v1/user', (route) => route.abort());
  await save.click();
  await expect(page.getByText("Couldn't change your password. Check your connection and try again.")).toBeVisible();
  await page.unroute('**/auth/v1/user');
  await page.route('**/auth/v1/user', (route) => route.fulfill({ status: 403, json: { error_code: 'session_not_found', msg: 'RAW' } }));
  await save.click();
  await expect(page.getByText("You've been signed out, so your password wasn't changed.")).toBeVisible();
  await expect(page.getByText(/RAW/)).toHaveCount(0);
  await page.unroute('**/auth/v1/user');

  const before = (await calls(page)).length;
  await save.click();
  await expect(page.getByRole('navigation', { name: 'Main' }).first()).toBeVisible();
  expect((await calls(page)).slice(before)).toEqual([{ call: 'password', password: 'saltmarsh-lantern' }, { call: 'logout', scope: 'others' }]);
  await page.reload();
  await expect(page.getByRole('navigation', { name: 'Main' }).first()).toBeVisible();
  await expect(choose(page)).toHaveCount(0);
  // No earlier page in this tab's history still holds the link's tokens.
  await page.goBack();
  await expect.poll(() => page.url()).not.toContain('access_token');
  expect(hydration).toEqual([]);
});

test('a failed sign-out elsewhere still counts as changed, and signing out here leaves the screen', async ({ page }) => {
  await page.goto(recoveryLink());
  await expect(choose(page)).toBeVisible();
  const before = (await calls(page)).length;
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  expect((await calls(page)).slice(before)).toEqual([{ call: 'logout', scope: 'local' }]);

  await page.goto('/friends');
  await page.goto(recoveryLink());
  await page.route('**/auth/v1/logout**', (route) => route.abort());
  await page.getByLabel('New password', { exact: true }).fill('saltmarsh-lantern');
  await page.getByRole('button', { name: 'Save Password' }).click();
  await expect(page.getByRole('navigation', { name: 'Main' }).first()).toBeVisible();
});

test('a made-up recovery address changes nothing, and only the tab with the link asks', async ({ page, context }) => {
  await page.route('**/auth/v1/user', (route) => route.fulfill({ status: 403, json: { error_code: 'bad_jwt', msg: 'RAW' } }));
  await open(page, recoveryLink());
  await expect(page.getByText(/That link didn't work/)).toBeVisible();
  await expect(choose(page)).toHaveCount(0);
  await page.unroute('**/auth/v1/user');
  await page.goto('/friends');
  await expect(page.locator('.boot-signed-out')).toHaveCount(0);

  const other = await context.newPage();
  await other.goto(recoveryLink());
  await expect(choose(other)).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Main' }).first()).toBeVisible();
  await expect(choose(page)).toHaveCount(0);
});

test('an expired link offers a new one and never shows words from the address', async ({ page }) => {
  await open(page, '/#error=access_denied&error_code=otp_expired&error_description=Visit+evil.example&sb=');
  await expect(page.getByText('That link didn\'t work. It may have expired or been used already. Send a new one.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send reset link' })).toBeVisible();
  await expect(page.getByText(/evil/)).toHaveCount(0);
  await expect.poll(() => page.url()).toBe('http://localhost:3102/');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page.getByText(/That link didn't work/)).toHaveCount(0);
});

test('Change Password in the account sheet checks the current one first', async ({ page }) => {
  await open(page);
  await page.getByRole('textbox', { name: /email/i }).fill('reviewer@example.test');
  await page.getByLabel('Password', { exact: true }).fill('review-only');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await page.getByRole('button', { name: /account/i }).first().click();
  await page.getByRole('button', { name: 'Change Password' }).click();
  const sheet = page.getByRole('dialog', { name: 'Change Password' });
  const before = (await calls(page)).length;
  await sheet.getByLabel('Current password', { exact: true }).fill('wrong-password');
  await sheet.getByLabel('New password', { exact: true }).fill('saltmarsh-lantern');
  await sheet.getByRole('button', { name: 'Change Password' }).click();
  await expect(sheet.getByText("That isn't your current password.")).toBeVisible();
  expect((await calls(page)).length).toBe(before);
  await sheet.getByLabel('Current password', { exact: true }).fill('review-only');
  await sheet.getByLabel('New password', { exact: true }).press('Enter');
  await expect(page.getByText('Password changed.')).toBeVisible();
  await expect(sheet).toHaveCount(0);
  expect((await calls(page)).slice(before)).toEqual([{ call: 'password', password: 'saltmarsh-lantern' }, { call: 'logout', scope: 'others' }]);
});

test('a slow connection says the link is being checked, and a late answer never lands on another form', async ({ page }) => {
  let answer = () => {};
  const held = new Promise<void>((resolve) => { answer = resolve; });
  await page.route('**/auth/v1/user', async (route) => { await held; await route.continue(); });
  await page.goto(recoveryLink());
  await expect(page.getByText('Checking your link…')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Log in', exact: true })).toHaveCount(0);
  answer();
  await expect(choose(page)).toBeVisible();
  await page.getByRole('button', { name: 'Sign out' }).click();

  let refuse = () => {};
  const waiting = new Promise<void>((resolve) => { refuse = resolve; });
  await page.route('**/auth/v1/recover**', async (route) => { await waiting; await route.continue(); });
  await page.getByRole('textbox', { name: /email/i }).fill('nobody@example.test');
  await page.getByRole('button', { name: 'Forgot password?' }).click();
  await page.getByRole('button', { name: 'Send reset link' }).click();
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  const answered = page.waitForResponse('**/auth/v1/recover**');
  refuse();
  await answered;
  await expect(page.getByLabel('Password', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Log in', exact: true })).toBeEnabled();
  await expect(page.getByText(/reset link is on its way/)).toHaveCount(0);
});

test('Show stays beside the password and easy to tap on the narrowest phones', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto(recoveryLink());
  const show = await page.getByRole('button', { name: 'Show new password' }).boundingBox();
  const field = await page.getByLabel('New password', { exact: true }).boundingBox();
  expect(show!.height).toBeGreaterThanOrEqual(44);
  expect(Math.abs(show!.y + show!.height / 2 - (field!.y + field!.height / 2))).toBeLessThan(4);
});
