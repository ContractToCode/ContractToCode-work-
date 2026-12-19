import { expect, test } from '@playwright/test';
import { expectAccessible, signIn } from './helpers.ts';

// Runs against both versions: with live connections, and the Vercel one that asks every few seconds.
test('a chat shows when the other person comes online and leaves', async ({ page, browser }) => {
  test.setTimeout(150_000);
  await signIn(page, 'rohan@contracttocode.in');
  await page.goto('/chat');
  await page.getByRole('button', { name: 'New message' }).click();
  await page.getByRole('dialog').getByText('Ananya Iyer').click();
  const heading = page.getByRole('heading', { level: 1, name: 'Ananya Iyer' }).filter({ visible: true });
  await expect(heading).toBeVisible();
  const header = page.locator('header').filter({ has: heading });
  await expect(header.getByText('Offline')).toBeVisible({ timeout: 45_000 });

  const theirs = await browser.newContext();
  const ananya = await theirs.newPage();
  await signIn(ananya, 'ananya@contracttocode.in');
  await expect(header.getByText('Online')).toBeVisible({ timeout: 20_000 });
  await expectAccessible(page, 'online in chat');
  await page.screenshot({ path: 'screenshots/alerts/online@1440.png' });
  await theirs.close();
  await expect(header.getByText('Offline')).toBeVisible({ timeout: 45_000 });
});
