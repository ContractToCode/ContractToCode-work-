import { expect, test, type Page } from '@playwright/test';
import { expectAccessible, settle, signIn } from './helpers.ts';

// Screenshots for comparing with /design and for the owner's approval. Run after the functional specs.
const WIDTHS = [390, 768, 1440] as const;
const OUT = 'screenshots/stage-a';

async function shoot(page: Page, name: string, width: number) {
  await settle(page);
  await page.screenshot({ path: `${OUT}/${name}@${width}.png`, fullPage: true });
}

for (const width of WIDTHS) {
  test.describe(`at ${width}px`, () => {
    test.use({ viewport: { width, height: width === 390 ? 844 : 1024 } });

    test('login screens', async ({ page }) => {
      await page.goto('/login');
      await shoot(page, 'login-signin', width);
      await page.getByRole('tab', { name: 'First-time setup' }).click();
      await shoot(page, 'login-first-time', width);
      await page.getByRole('tab', { name: 'Sign in' }).click();
      await page.getByLabel('Work email').fill('sneha@contracttocode.in');
      await page.getByLabel('Password', { exact: true }).fill('wrong-password');
      await page.getByRole('button', { name: 'Sign in to Team Hub' }).click();
      await expect(page.getByText('That email and password don’t match.')).toBeVisible();
      await shoot(page, 'login-error', width);
    });

    test('people screens', async ({ page }) => {
      await signIn(page, 'aarav@contracttocode.in');
      await expect(page).toHaveURL(/\/dashboard$/);
      await page.goto('/people');
      await expect(page.getByRole('heading', { name: 'People & Roles' })).toBeVisible();
      await expectAccessible(page, `people @${width}`);
      await shoot(page, 'people', width);
      await page.getByRole('button', { name: 'Add person' }).click();
      await shoot(page, 'people-add', width);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toBeHidden();
    });

    test('account (BDE)', async ({ page }) => {
      await signIn(page, 'vikram@contracttocode.in');
      await expect(page).toHaveURL(/\/my-day$/);
      await page.goto('/account');
      await expect(page.getByRole('heading', { name: 'Your account' })).toBeVisible();
      await expectAccessible(page, `account @${width}`);
      await shoot(page, 'account-bde', width);
    });

    test('design preview (new screens for approval)', async ({ page }) => {
      const screens = [
        'leads',
        'quick-add',
        'close-deal',
        'client',
        'tasks',
        'task-detail',
        'section',
        'chat-list',
        'more',
        'call-window',
      ];
      for (const s of screens) {
        await page.goto(`http://localhost:5174/design-preview/${s}`);
        await expect(page.locator('#main')).toBeVisible();
        await expectAccessible(page, `preview ${s} @${width}`);
        await shoot(page, `preview-${s}`, width);
      }
    });
  });
}
