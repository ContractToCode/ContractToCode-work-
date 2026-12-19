import { expect, test, type Page } from '@playwright/test';
import { PASSWORD, settle, signIn } from './helpers.ts';

// What axe can't see: page names, where the keyboard is after changing page, very narrow and zoomed-in screens.
const FOUNDER = [
  '/dashboard',
  '/my-day',
  '/sections/bde',
  '/leads',
  '/tasks',
  '/calendar',
  '/chat',
  '/people',
  '/account',
];

test('every page has its own name and one main heading', async ({ page }) => {
  await page.goto('/login');
  await expect(page).toHaveTitle('Sign in · Team Hub');
  await signIn(page, 'aarav@contracttocode.in');
  const titles = new Set<string>();
  for (const path of FOUNDER) {
    await page.goto(path);
    await settle(page);
    titles.add(await page.title());
    await expect(page.locator('h1:visible'), path).toHaveCount(1);
  }
  expect([...titles]).toHaveLength(FOUNDER.length);
  await page.goto('/nowhere');
  await expect(page).toHaveTitle(/^(\(\d+\) )?Page not found · Team Hub$/);
});

test('keyboard only: changing page puts you at the new page’s content, at the top', async ({ page }) => {
  await signIn(page, 'aarav@contracttocode.in');
  await expect(page.getByRole('heading', { name: /posted today/ })).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 600));
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Leads' }).focus();
  await page.evaluate(() => window.scrollTo(0, 600));
  await page.keyboard.press('Enter');
  await expect(page).toHaveTitle(/^(\(\d+\) )?Leads & clients · Team Hub$/);
  await expect(page.locator('#main')).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await page.keyboard.press('Tab');
  expect(await page.evaluate(() => Boolean(document.activeElement?.closest('#main')))).toBe(true);
  await page.goBack();
  await expect(page).toHaveTitle(/^(\(\d+\) )?Founder dashboard · Team Hub$/);
});

test('nothing is cut off at 320 px (a small phone, or 400% zoom)', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/login');
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  expect(await fits(), '/login').toBe(true);
  await signIn(page, 'aarav@contracttocode.in');
  for (const path of FOUNDER) {
    await page.goto(path);
    await settle(page);
    expect.soft(await fits(), path).toBe(true);
  }
});

test.describe('a browser shared by two people', () => {
  const signInHere = async (page: Page, who: string) => {
    await page.getByLabel('Work email').fill(`${who}@contracttocode.in`);
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in to Team Hub' }).click();
  };

  test('the next person never gets the last person’s text', async ({ context }) => {
    const [one, two] = [await context.newPage(), await context.newPage()];
    await signIn(one, 'priya@contracttocode.in');
    await two.goto('/my-day');
    const done = two.getByLabel('What I did today');
    await expect(done).toHaveValue(/NammaHealth/);
    await settle(two); // live updates are connected
    await one.getByRole('button', { name: 'Sign out' }).click();
    await expect(two).toHaveURL(/\/login$/);
    await signInHere(two, 'vikram');
    await expect(done).toHaveValue(/product demos/);
  });

  test('signing out works from a tab that was open before a newer sign-in', async ({ context }) => {
    const [one, two] = [await context.newPage(), await context.newPage()];
    await signIn(one, 'priya@contracttocode.in');
    await settle(one);
    await context.clearCookies(); // the second tab gets a sign-in of its own
    await signIn(two, 'priya@contracttocode.in');
    await one.getByRole('button', { name: 'Sign out' }).click();
    await expect(one).toHaveURL(/\/login$/);
    await one.goto('/my-day');
    await expect(one).toHaveURL(/\/login$/); // really signed out
  });

  test('if signing out fails, it says so', async ({ page }) => {
    await signIn(page, 'priya@contracttocode.in');
    await page.route('**/api/auth/logout', (r) => r.abort());
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page.getByText('You’re still signed in.')).toBeVisible();
    await expect(page).toHaveURL(/\/my-day$/);
    await page.unroute('**/api/auth/logout');
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByText('You’re still signed in.')).toBeHidden();
  });
});
