import { expect, test, type Page } from '@playwright/test';
import { expectAccessible, settle, signIn } from './helpers.ts';

// Stage D screenshots (leads & clients, tasks, calendar), compared with design/_renders (screens 5, 9, 13)
// and the approved design-preview screens. Runs before the specs that change data.
const WIDTHS = [390, 768, 1440] as const;
const OUT = 'screenshots/stage-d';

async function shoot(page: Page, name: string, width: number, fullPage = true) {
  await settle(page);
  await page.screenshot({ path: `${OUT}/${name}@${width}.png`, fullPage });
}

for (const width of WIDTHS) {
  test.describe(`at ${width}px`, () => {
    test.use({ viewport: { width, height: width === 390 ? 844 : 1024 } });

    test('BDE: leads, quick add, close deal', async ({ page }) => {
      await signIn(page, 'priya@contracttocode.in');
      await page.goto('/leads');
      await expect(page.getByRole('heading', { name: 'Leads & clients' })).toBeVisible();
      await expect(page.getByText('Open 9 days')).toBeVisible();
      await expectAccessible(page, `leads @${width}`);
      await shoot(page, 'leads-bde', width);

      await page.getByRole('button', { name: 'Add lead' }).first().click();
      await expect(page.getByLabel('Company or person')).toBeFocused();
      await expectAccessible(page, `quick add @${width}`);
      await shoot(page, 'quick-add', width, false);
      await page.keyboard.press('Escape');

      await page.getByRole('button', { name: 'Close deal: Zephyr Foods' }).click();
      await expect(page.getByRole('dialog', { name: 'Close deal: Zephyr Foods' })).toBeVisible();
      await expect(page.getByText('Rohan Kulkarni')).toBeVisible();
      await expectAccessible(page, `close deal @${width}`);
      await shoot(page, 'close-deal', width, false);
    });

    test('founder: client page, tasks, task detail, calendar', async ({ page }) => {
      await signIn(page, 'aarav@contracttocode.in');
      await page.goto('/leads?view=clients');
      await page.getByRole('link', { name: 'NammaHealth', exact: true }).click();
      await expect(page.getByRole('heading', { name: 'NammaHealth' })).toBeVisible();
      await expect(page.getByText('₹12,00,000', { exact: true })).toBeVisible();
      await expectAccessible(page, `client @${width}`);
      await shoot(page, 'client', width);

      await page.goto('/tasks');
      await expect(page.getByRole('heading', { name: 'Tasks board' })).toBeVisible();
      await expectAccessible(page, `tasks @${width}`);
      await shoot(page, 'tasks', width);
      if (width === 390) await page.getByRole('tab', { name: /^Doing/ }).click();
      await page.getByRole('button', { name: /FinServe Razorpay webhook secret/ }).click();
      await expect(page.getByRole('dialog', { name: 'FinServe Razorpay webhook secret' })).toBeVisible();
      await expectAccessible(page, `task detail @${width}`);
      await shoot(page, 'task-detail', width, false);
      await page.keyboard.press('Escape');

      await page.goto('/calendar');
      await expect(page.getByText('Kaveri retainer call').filter({ visible: true })).toBeVisible();
      await expectAccessible(page, `calendar @${width}`);
      await shoot(page, 'calendar-week', width);
      if (width === 1440) {
        await page.getByRole('tab', { name: 'Month' }).click();
        await expectAccessible(page, 'calendar month');
        await shoot(page, 'calendar-month', width);
        await page.getByRole('tab', { name: 'Week' }).click();
      }
      await page.getByRole('button', { name: /^(\+ )?(New event|Event)$/ }).filter({ visible: true }).click();
      await expect(page.getByRole('dialog', { name: 'New team event' })).toBeVisible();
      await expectAccessible(page, `new event @${width}`);
      await shoot(page, 'new-event', width, false);
    });

    test('developer: my clients without amounts, section tasks', async ({ page }) => {
      await signIn(page, 'rohan@contracttocode.in');
      await page.goto('/leads');
      await expect(page.getByRole('heading', { name: 'My clients' })).toBeVisible();
      await expect(page.getByText('NammaHealth')).toBeVisible();
      await expect(page.getByText('FinServe Billing')).toHaveCount(0);
      await expectAccessible(page, `my clients @${width}`);
      await shoot(page, 'my-clients-dev', width);
      await page.getByRole('link', { name: 'NammaHealth', exact: true }).click();
      await expect(page.getByText('Delivery', { exact: true })).toBeVisible();
      await expect(page.getByText(/₹/)).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Move here' })).toHaveCount(0);
      await expectAccessible(page, `client (dev) @${width}`);
      await shoot(page, 'client-dev', width);
    });
  });
}
