import { expect, test } from '@playwright/test';
import { expectAccessible, signIn } from './helpers.ts';

test('a message reaches the section at once, with an unread count on Chat', async ({ page, browser }) => {
  await signIn(page, 'ananya@contracttocode.in');
  const other = await browser.newContext();
  const rohan = await other.newPage();
  await signIn(rohan, 'rohan@contracttocode.in');
  const list = rohan.waitForResponse((r) => new URL(r.url()).pathname === '/api/chat');
  await rohan.goto('/my-day');
  const chatLink = rohan
    .getByRole('navigation', { name: 'Main' })
    .filter({ visible: true })
    .getByRole('link', { name: /^Chat/ });
  // Count from the real number: the link shows before its count has loaded.
  const { channels } = (await (await list).json()) as { channels: { unread: number }[] };
  const before = channels.reduce((n, c) => n + c.unread, 0);
  console.log(`unread before: ${before}`);
  await expect(chatLink).toHaveText(before ? new RegExp(`^Chat${before}`) : /^Chat$/);

  await page.goto('/chat');
  await page.getByRole('link', { name: /#developers/ }).click();
  const box = page.getByLabel('Message #developers');
  await box.fill('Webhook secret arrived — deploying reconciliation now.');
  await box.press('Enter');
  await expect(page.getByRole('log')).toContainText('Webhook secret arrived');
  await expect(box).toHaveValue('');

  // Rohan's tab updates without a reload.
  await expect(chatLink).toContainText(String(before + 1));
  await chatLink.click();
  await rohan.getByRole('link', { name: /#developers/ }).click();
  await expect(rohan.getByRole('log')).toContainText('Webhook secret arrived');
  // Reading it clears the count.
  await expect(chatLink).not.toContainText(String(before + 1));
  await other.close();
});

test('a BDE never sees developer or founder channels, even by link', async ({ page, browser }) => {
  const founder = await browser.newContext();
  const aarav = await founder.newPage();
  await signIn(aarav, 'aarav@contracttocode.in');
  await aarav.goto('/chat');
  await aarav.getByRole('link', { name: /#founders/ }).click();
  await expect(aarav).toHaveURL(/\/chat\/[a-f0-9]{24}$/);
  const foundersUrl = aarav.url();
  await founder.close();

  await signIn(page, 'priya@contracttocode.in');
  await page.goto('/chat');
  await expect(page.getByRole('link', { name: /#bde/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /#developers|#founders/ })).toHaveCount(0);
  await page.goto(new URL(foundersUrl).pathname);
  await expect(page.getByRole('heading', { name: 'This chat isn’t available' })).toBeVisible();
});

test('direct messages: start one, and only the other person gets it', async ({ page, browser }) => {
  await signIn(page, 'priya@contracttocode.in');
  await page.goto('/chat');
  await page.getByRole('button', { name: 'New message' }).click();
  await page.getByLabel('Find a person').fill('ana');
  await page.getByRole('button', { name: /Ananya Iyer/ }).click();
  await expect(page.getByRole('log', { name: 'Messages in Ananya Iyer' })).toBeVisible();
  await expect(page.getByRole('dialog')).toBeHidden();
  const box = page.getByLabel('Message Ananya');
  // The cursor lands in the message box, ready to type.
  await expect(box).toBeFocused();
  await box.fill('Can you look at the BlueDart portal bug?');
  await box.press('Enter');
  await expect(page.getByRole('log')).toContainText('BlueDart portal bug');

  const other = await browser.newContext();
  const ananya = await other.newPage();
  await signIn(ananya, 'ananya@contracttocode.in');
  await ananya.goto('/chat');
  await ananya.getByRole('link', { name: /Priya Nair/ }).click();
  await expect(ananya.getByRole('log')).toContainText('BlueDart portal bug');
  await other.close();
});

test('a founder takes a blocker to the section chat', async ({ page }) => {
  await signIn(page, 'kavita@contracttocode.in');
  await page.goto('/dashboard');
  const blocker = page.locator('[id^="blocker-"]').filter({ hasText: 'Ananya Iyer' });
  await blocker.getByRole('button', { name: 'Discuss in chat: Ananya’s update' }).click();
  const dialog = page.getByRole('dialog', { name: 'Discuss in #developers' });
  await expect(dialog).toContainText('The update’s text isn’t copied into chat.');
  await dialog.getByLabel(/Your message/).fill('Who can chase the FinServe IT team today?');
  await dialog.getByRole('button', { name: 'Post to #developers' }).click();
  await expect(page.getByRole('log', { name: 'Messages in #developers' })).toContainText(
    'Who can chase the FinServe IT team today?',
  );
  await expect(page.getByRole('link', { name: /About Ananya’s update/ })).toBeVisible();
});

test('a message that fails stays in view and can be retried, even after sending another', async ({
  page,
}) => {
  await signIn(page, 'karthik@contracttocode.in');
  await page.goto('/chat');
  await page.getByRole('link', { name: /#developers/ }).click();
  const box = page.getByLabel('Message #developers');
  await expect(box).toBeVisible();
  let fail = true;
  await page.route('**/api/chat/*/messages', async (route) => {
    const req = route.request();
    if (req.method() === 'POST' && fail && req.postData()?.includes('First, fails')) return route.abort();
    return route.fallback();
  });
  await box.fill('First, fails');
  await box.press('Enter');
  await box.fill('Second, arrives');
  await box.press('Enter');
  const log = page.getByRole('log');
  await expect(log).toContainText('Second, arrives');
  await expect(log).toContainText('Not sent.');
  // Still there after switching channel and back.
  await page.getByRole('link', { name: /#all-hands/ }).click();
  await page.getByRole('link', { name: /#developers/ }).click();
  await expect(log).toContainText('First, fails');
  await expectAccessible(page, 'failed message');
  fail = false;
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByRole('button', { name: 'Retry' })).toHaveCount(0);
  await page.reload();
  await expect(log.getByText('First, fails')).toHaveCount(1);
});

test('a failed refresh keeps the conversation on screen', async ({ page }) => {
  await signIn(page, 'karthik@contracttocode.in');
  await page.goto('/chat');
  await page.getByRole('link', { name: /#developers/ }).click();
  const log = page.getByRole('log');
  await expect(log).toContainText('RBAC migration');
  await page.route('**/api/chat/*/messages*', (route) =>
    route.fulfill({
      status: 429,
      json: { error: { code: 'RATE_LIMIT', message: 'Slow down a little and try again.' } },
    }),
  );
  // Coming back to the channel refreshes it in the background.
  await page.getByRole('link', { name: /#all-hands/ }).click();
  await page.getByRole('link', { name: /#developers/ }).click();
  await expect(page.getByText('Couldn’t refresh, so this may be out of date.')).toBeVisible();
  await expect(log).toContainText('RBAC migration');
});

for (const [name, viewport] of [
  ['desktop', { width: 1440, height: 900 }],
  ['phone', { width: 390, height: 844 }],
] as const) {
  test(`loading older messages keeps your place (${name})`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await signIn(page, 'karthik@contracttocode.in');
    const id = (n: number) => n.toString(16).padStart(24, '0');
    const author = { id: id(9999), name: 'Rohan Kulkarni', role: 'developer', section: 'developers' };
    const make = (from: number, to: number) =>
      Array.from({ length: to - from }, (_, i) => ({
        id: id(from + i),
        author,
        text: `Line ${from + i}`,
        createdAt: new Date(Date.UTC(2026, 11, 1, 6, from + i)).toISOString(),
        about: null,
      }));
    await page.route('**/api/chat/*/messages*', (route) =>
      route.fulfill({
        json: route.request().url().includes('before=')
          ? { messages: make(1, 51), more: false }
          : { messages: make(51, 101), more: true },
      }),
    );
    await page.goto('/chat');
    await page.getByRole('link', { name: /#developers/ }).click();
    await expect(page.getByText('Line 100', { exact: true })).toBeInViewport();
    const button = page.getByRole('button', { name: 'Load older messages' });
    await button.scrollIntoViewIfNeeded();
    const anchor = page.getByText('Line 51', { exact: true });
    const before = (await anchor.boundingBox())!.y;
    await button.click();
    await expect(page.getByText('Line 1', { exact: true })).toBeAttached();
    const after = (await anchor.boundingBox())!.y;
    // The button itself goes away (nothing older), so allow for its height, not a whole page of messages.
    expect(Math.abs(after - before)).toBeLessThan(120);
  });
}

test('a link about an earlier update opens that day', async ({ page }) => {
  await signIn(page, 'ananya@contracttocode.in');
  const day = new Date(Date.now() - 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  await page.goto(`/sections/developers?date=${day}`);
  await expect(page.getByRole('heading', { name: /^Section updates, / })).toBeVisible();
  await expectAccessible(page, 'earlier section day');
  await page.getByRole('link', { name: 'See today’s updates' }).click();
  await expect(page.getByRole('heading', { name: 'Today’s section updates' })).toBeVisible();
});
