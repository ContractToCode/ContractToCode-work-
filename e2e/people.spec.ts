import { expect, test } from '@playwright/test';
import { expectAccessible, signIn } from './helpers.ts';

test.beforeEach(async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await signIn(page, 'aarav@contracttocode.in');
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto('/people');
  await expect(page.getByRole('heading', { name: 'People & Roles' })).toBeVisible();
});

test('add person shows the temporary password once, with Copy', async ({ page }) => {
  await page.getByRole('button', { name: 'Add person' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Add person' })).toBeVisible();
  await expectAccessible(page, 'add person');
  await dialog.getByLabel('Full name').fill('Arjun Bhat');
  await dialog.getByLabel('Work email').fill('arjun@contracttocode.in');
  await dialog.getByText('BDE', { exact: true }).click();
  await dialog.getByRole('button', { name: 'Add person' }).click();
  await expect(dialog.getByRole('heading', { name: 'Arjun’s temporary password' })).toBeVisible();
  const temp = (await dialog.getByLabel('Temporary password').textContent())!.trim();
  expect(temp).toMatch(/^[A-Za-z2-9]{4}-[A-Za-z2-9]{4}-[A-Za-z2-9]{4}$/);
  await dialog.getByRole('button', { name: 'Copy' }).click();
  await expect(dialog.getByRole('button', { name: 'Copied' })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(temp);
  await expectAccessible(page, 'temp password');
  // Escape must not lose the one-time password by accident.
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(
    page
      .getByRole('row', { name: /Arjun Bhat/ })
      .getByText('Not signed in yet')
      .filter({ visible: true }),
  ).toBeVisible();
});

test('empty form says what is missing, and the cursor starts in Full name', async ({ page }) => {
  await page.getByRole('button', { name: 'Add person' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Full name')).toBeFocused();
  await dialog.getByRole('button', { name: 'Add person' }).click();
  await expect(dialog.getByText('Enter their full name.')).toBeVisible();
  await expect(dialog.getByText('Choose a role.')).toBeVisible();
  await expect(dialog.getByLabel('Full name')).toBeFocused();
  await expectAccessible(page, 'add person errors');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('button', { name: 'Add person' })).toBeFocused();
});

test('duplicate email is explained next to the field', async ({ page }) => {
  await page.getByRole('button', { name: 'Add person' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Full name').fill('Priya Again');
  await dialog.getByLabel('Work email').fill('priya@contracttocode.in');
  await dialog.getByText('Developer', { exact: true }).click();
  await dialog.getByRole('button', { name: 'Add person' }).click();
  await expect(dialog.getByText('Someone already uses that email.')).toBeVisible();
});

test('change role and reset password', async ({ page }) => {
  const row = page.getByRole('row', { name: /Siddharth Rao/ });
  await row.getByRole('button', { name: 'More actions for Siddharth Rao' }).click();
  await page.getByRole('menuitem', { name: 'Change role' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByText('BDE', { exact: true }).click();
  await dialog.getByRole('button', { name: 'Save role' }).click();
  await expect(dialog).toBeHidden();
  await expect(row.getByText('BDE', { exact: true })).toBeVisible();

  await row.getByRole('button', { name: 'Reset password' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Reset password' }).click();
  await expect(
    page.getByRole('dialog').getByRole('heading', { name: 'Siddharth’s temporary password' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(row.getByText('Not signed in yet').filter({ visible: true })).toBeVisible();
});

test('keyboard only: open the menu, move with arrows, close with Escape', async ({ page }) => {
  const btn = page.getByRole('button', { name: 'More actions for Rohan Kulkarni' });
  await btn.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menuitem', { name: 'Change role' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('menuitem', { name: 'Deactivate' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toBeHidden();
  await expect(btn).toBeFocused();
});
