import { expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

export const PASSWORD = 'hub-dev-password-1';

/** Signs in and waits until the app has left /login. Pass `expectRefusal` when the sign-in should fail. */
export async function signIn(page: Page, email: string, password = PASSWORD, opts: { expectRefusal?: boolean } = {}) {
  await page.goto('/login');
  await page.getByLabel('Work email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in to Team Hub' }).click();
  if (!opts.expectRefusal) await page.waitForURL((u) => !u.pathname.endsWith('/login'));
}

/** Fails on any WCAG 2.2 A/AA violation. */
export async function expectAccessible(page: Page, label: string) {
  await settle(page); // measure the resting state, not mid-animation
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  const summary = results.violations.map(
    (v) =>
      `${v.id} (${v.impact}): ${v.nodes.length}× ${v.nodes
        .map((n) => n.target.join(' '))
        .slice(0, 3)
        .join(' | ')}`,
  );
  expect(summary, `axe violations on ${label}`).toEqual([]);
}

/** Wait for fonts and animations to settle before a screenshot. */
export async function settle(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(900);
}
