import { expect, test } from '@playwright/test';
import { PASSWORD, expectAccessible, signIn } from './helpers.ts';

test('founder signs in and lands on the dashboard; People is one click away', async ({ page }) => {
  await signIn(page, 'aarav@contracttocode.in');
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.getByRole('link', { name: 'People' }).first().click();
  await expect(page.getByRole('heading', { name: 'People & Roles' })).toBeVisible();
  await expect(page.getByText('11 active members')).toBeVisible();
  await expectAccessible(page, 'people');
});

test('wrong password shows a clear message and keeps the form usable', async ({ page }) => {
  await page.goto('/login');
  await expectAccessible(page, 'login');
  await page.getByLabel('Work email').fill('vikram@contracttocode.in');
  await page.getByLabel('Password', { exact: true }).fill('not-the-password');
  await page.getByRole('button', { name: 'Sign in to Team Hub' }).click();
  await expect(page.getByText('That email and password don’t match.')).toBeVisible();
  await expect(page.getByLabel('Password', { exact: true })).toBeEditable();
});

test('BDE never sees People and is sent home if they try', async ({ page }) => {
  await signIn(page, 'priya@contracttocode.in');
  await expect(page).toHaveURL(/\/my-day$/);
  await expect(page.getByRole('link', { name: 'People' })).toHaveCount(0);
  await page.goto('/people');
  await expect(page).toHaveURL(/\/my-day$/);
  await page.goto('/account');
  await expectAccessible(page, 'account');
});

test('temporary password must be replaced at first sign-in', async ({ page }) => {
  await signIn(page, 'kabir@contracttocode.in', 'Temp-Pass-4821');
  await expect(page).toHaveURL(/\/set-password$/);
  await expectAccessible(page, 'set-password');
  await page.goto('/account');
  await expect(page).toHaveURL(/\/set-password$/);
  await page.getByLabel('New password', { exact: true }).fill('kabir-own-password');
  await page.getByLabel('Confirm new password').fill('kabir-own-password');
  await page.getByRole('button', { name: 'Save password & continue' }).click();
  await expect(page).toHaveURL(/\/my-day$/);
  await page.getByRole('button', { name: 'Sign out' }).first().click();
  await expect(page).toHaveURL(/\/login$/);
  await signIn(page, 'kabir@contracttocode.in', 'kabir-own-password');
  await expect(page).toHaveURL(/\/my-day$/);
});

test('first-time setup tab works in one step', async ({ page, request }) => {
  // A founder creates Neha, then Neha uses the First-time setup tab.
  const founder = await request.post('/api/auth/login', {
    data: { email: 'aarav@contracttocode.in', password: PASSWORD },
    headers: { Origin: 'http://localhost:4310' },
  });
  const { me } = await founder.json();
  const created = await request.post('/api/people', {
    data: { name: 'Neha Gupta', email: 'neha@contracttocode.in', role: 'developer' },
    headers: { Origin: 'http://localhost:4310', 'x-csrf-token': me.csrfToken },
  });
  const { tempPassword } = await created.json();
  await page.goto('/login');
  await page.getByRole('tab', { name: 'First-time setup' }).click();
  await page.getByLabel('Work email').fill('neha@contracttocode.in');
  await page.getByLabel('Temporary password').fill(tempPassword);
  await page.getByLabel('New password', { exact: true }).fill('neha-own-password');
  await page.getByLabel('Confirm new password').fill('neha-own-password');
  await page.getByRole('button', { name: 'Save password & continue' }).click();
  await expect(page).toHaveURL(/\/my-day$/);
  await expect(page.getByText('Neha Gupta').first()).toBeVisible();
});

test('deactivating someone signs them out live, without a refresh', async ({ browser }) => {
  const meera = await (await browser.newContext()).newPage();
  await signIn(meera, 'meera@contracttocode.in');
  await expect(meera).toHaveURL(/\/my-day$/);
  await meera.waitForTimeout(1500); // live connection starts after first paint

  const founder = await (await browser.newContext()).newPage();
  await signIn(founder, 'aarav@contracttocode.in');
  await founder.goto('/people');
  const row = founder.getByRole('row', { name: /Meera Krishnan/ });
  await row.getByRole('button', { name: 'More actions for Meera Krishnan' }).click();
  await founder.getByRole('menuitem', { name: 'Deactivate' }).click();
  await founder.getByRole('dialog').getByRole('button', { name: 'Deactivate' }).click();
  await expect(row.getByText('Deactivated').filter({ visible: true })).toBeVisible();

  await expect(meera).toHaveURL(/\/login$/, { timeout: 10_000 });
  await signIn(meera, 'meera@contracttocode.in', undefined, { expectRefusal: true });
  await expect(meera.getByText('That email and password don’t match.')).toBeVisible();
});

test('first Founder setup on an empty server, once only', async ({ page }) => {
  await page.goto('http://localhost:4311/login');
  await expect(page.getByRole('heading', { name: 'Set up Team Hub' })).toBeVisible();
  await expectAccessible(page, 'setup');
  await page.getByLabel('Setup code').fill('dev-setup-code-not-for-production');
  await page.getByLabel('Your full name').fill('Aarav Mehta');
  await page.getByLabel('Work email').fill('aarav@contracttocode.in');
  await page.getByLabel('Password', { exact: true }).fill('aarav-founder-pw');
  await page.getByLabel('Confirm password').fill('aarav-founder-pw');
  await page.getByRole('button', { name: 'Create Founder account' }).click();
  await expect(page).toHaveURL(/4311\/dashboard$/);
  await expect(page.getByRole('heading', { name: 'It’s just you so far' })).toBeVisible();
  await expectAccessible(page, 'empty dashboard');
  await page.getByRole('link', { name: 'Add people' }).click();
  await expect(page).toHaveURL(/4311\/people$/);
  await expect(page.getByRole('heading', { name: 'It’s just you so far' })).toBeVisible();
});
