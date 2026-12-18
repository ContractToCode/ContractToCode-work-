import { expect, test, type Page } from '@playwright/test';
import { expectAccessible, settle, signIn } from './helpers.ts';

// Stage E screenshots (chat), compared with design/_renders (screens 6 and 11) and the approved
// chat-list preview. Runs before the specs that change data.
const WIDTHS = [390, 768, 1440] as const;
const OUT = 'screenshots/stage-e';

async function shoot(page: Page, name: string, width: number, fullPage = false) {
  await settle(page);
  await page.screenshot({ path: `${OUT}/${name}@${width}.png`, fullPage });
}

for (const width of WIDTHS) {
  test.describe(`at ${width}px`, () => {
    test.use({ viewport: { width, height: width === 390 ? 844 : 1024 } });

    test('founder: chat list, channel, new message', async ({ page }) => {
      await signIn(page, 'aarav@contracttocode.in');
      await page.goto('/chat');
      if (width < 1024) {
        await expect(page.getByRole('heading', { name: 'Chat', exact: true })).toBeVisible();
        await expectAccessible(page, `chat list @${width}`);
        await shoot(page, 'chat-list', width, true);
        await page.getByRole('link', { name: /#developers/ }).click();
      }
      await expect(page.getByRole('log', { name: 'Messages in #developers' })).toContainText('RBAC migration is live on staging');
      await expectAccessible(page, `channel @${width}`);
      await shoot(page, 'channel-developers', width);

      if (width < 1024) await page.getByRole('link', { name: 'All chats' }).click();
      await page.getByRole('button', { name: 'New message' }).click();
      await expect(page.getByRole('dialog', { name: 'New message' })).toBeVisible();
      await expect(page.getByRole('button', { name: /Rohan Kulkarni/ })).toBeVisible();
      await expectAccessible(page, `new message @${width}`);
      await shoot(page, 'new-message', width);
      await page.keyboard.press('Escape');
    });

    test('BDE: own channel only', async ({ page }) => {
      await signIn(page, 'vikram@contracttocode.in');
      await page.goto('/chat');
      await page.getByRole('link', { name: /#bde/ }).click();
      await expect(page.getByRole('log', { name: 'Messages in #bde' })).toContainText('Kaveri want an answer by Friday.');
      await expect(page.getByRole('link', { name: /#developers/ })).toHaveCount(0);
      await expectAccessible(page, `bde channel @${width}`);
      await shoot(page, 'channel-bde', width);
    });
  });
}
