import { expect, test, type Page } from '@playwright/test';
import { expectAccessible, settle, signIn } from './helpers.ts';

// Stage B screenshots, compared with design/_renders (screens 2, 3, 4, 9, 10). Runs before specs that change data.
const WIDTHS = [390, 768, 1440] as const;
const OUT = 'screenshots/stage-b';

async function shoot(page: Page, name: string, width: number) {
  await settle(page);
  await page.screenshot({ path: `${OUT}/${name}@${width}.png`, fullPage: true });
}

for (const width of WIDTHS) {
  test.describe(`at ${width}px`, () => {
    test.use({ viewport: { width, height: width === 390 ? 844 : 1024 } });

    test('founder dashboard', async ({ page }) => {
      await signIn(page, 'aarav@contracttocode.in');
      await expect(page.getByRole('heading', { name: '9 of 11 people have posted today' })).toBeVisible();
      await expect(page.getByRole('table')).toBeVisible();
      await expectAccessible(page, `dashboard @${width}`);
      await shoot(page, 'dashboard', width);
      await page.getByRole('button', { name: 'Reply to Sneha Reddy' }).click();
      await expect(page.getByLabel('Reply to Sneha Reddy')).toBeFocused();
      await expectAccessible(page, `dashboard reply @${width}`);
      await page.getByLabel('Reply to Sneha Reddy').scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${OUT}/dashboard-reply@${width}.png` });
    });

    test('founder: my update and a section page', async ({ page }) => {
      await signIn(page, 'kavita@contracttocode.in');
      await page.goto('/my-day');
      await expect(page.getByRole('heading', { name: /My update/ })).toBeVisible();
      await expectAccessible(page, `founder my update @${width}`);
      await shoot(page, 'my-update-founder', width);
      await page.goto('/sections/developers');
      await expect(page.getByRole('heading', { name: 'Developers' })).toBeVisible();
      await expectAccessible(page, `section dev (founder) @${width}`);
      await shoot(page, 'section-dev-founder', width);
    });

    test('BDE: my day (posted), section, more', async ({ page }) => {
      await signIn(page, 'priya@contracttocode.in');
      await expect(page.getByText(/Posted at \d\d:\d\d IST/).filter({ visible: true })).toBeVisible();
      await expectAccessible(page, `my day posted @${width}`);
      await shoot(page, 'my-day-bde-posted', width);
      await page.goto('/sections/bde');
      await expect(page.getByRole('heading', { name: 'Business Development (BDE)' })).toBeVisible();
      await expectAccessible(page, `section bde @${width}`);
      await shoot(page, 'section-bde', width);
      await page.goto('/more');
      await expect(page.getByRole('link', { name: /My section/ })).toBeVisible();
      await expectAccessible(page, `more @${width}`);
      await shoot(page, 'more-bde', width);
    });

    test('developer: empty form (not posted yet)', async ({ page }) => {
      await signIn(page, 'karthik@contracttocode.in'); // has not posted in the sample data
      await expect(page.getByText('Not started').filter({ visible: true })).toBeVisible();
      await expectAccessible(page, `my day dev @${width}`);
      await shoot(page, 'my-day-dev', width);
    });
  });
}
