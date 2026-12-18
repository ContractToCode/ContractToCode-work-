import { expect, test } from '@playwright/test';
import { expectAccessible, signIn } from './helpers.ts';

test('a developer fills My day, it autosaves, and posting shows up live on the founder dashboard', async ({ browser }) => {
  const founder = await (await browser.newContext()).newPage();
  await signIn(founder, 'aarav@contracttocode.in');
  // Counts depend on what earlier specs did (one spec deactivates Meera), so compare before/after.
  const headline = founder.getByRole('heading', { level: 1 });
  await expect(headline).toHaveText(/^\d+ of \d+ people have posted today$/);
  const [posted, total] = ((await headline.textContent()) ?? '').match(/\d+/g)!.map(Number) as [number, number];

  const dev = await (await browser.newContext()).newPage();
  await signIn(dev, 'karthik@contracttocode.in');
  await expect(dev).toHaveURL(/\/my-day$/);
  // Posting an empty update is stopped with a clear message.
  await dev.getByRole('button', { name: 'Post update' }).click();
  await expect(dev.getByText('Write what you did today before posting.')).toBeVisible();
  await expect(dev.getByLabel('What I did today')).toBeFocused();
  await dev.getByRole('button', { name: 'One more: Tasks finished' }).click();
  await dev.getByRole('button', { name: 'One more: Tasks finished' }).click();
  await dev.getByRole('textbox', { name: 'Hours' }).fill('6.5');
  await dev.getByRole('textbox', { name: 'Hours' }).press('Enter');
  await dev.getByLabel('What I did today').fill('Shipped the invoice PDF export.');
  await expect(dev.getByText(/Draft saved at \d\d:\d\d IST/).filter({ visible: true })).toBeVisible({ timeout: 5000 });

  // Drafts stay private: the founder's count doesn't change.
  await dev.reload();
  await expect(dev.getByLabel('What I did today')).toHaveValue('Shipped the invoice PDF export.');
  await expect(dev.getByRole('textbox', { name: 'Tasks finished' })).toHaveValue('2');
  await expect(dev.getByRole('textbox', { name: 'Hours' })).toHaveValue('6.5');
  await expect(headline).toHaveText(`${posted} of ${total} people have posted today`);

  // Edit, then post while the autosave is still on its way (the race the review found): the newest text wins.
  await dev.getByLabel('What I did today').fill('Shipped the invoice PDF export and its tests.');
  await dev.waitForTimeout(1300);
  await dev.getByRole('button', { name: 'Post update' }).click();
  await expect(dev.getByText('Daily update posted to Founder Dashboard.')).toBeVisible();
  await expect(dev.getByText(/Posted at \d\d:\d\d IST/).filter({ visible: true })).toBeVisible();
  await expectAccessible(dev, 'my day after posting');

  // No refresh on the founder side.
  await expect(headline).toHaveText(`${posted + 1} of ${total} people have posted today`, { timeout: 10_000 });
  await expect(founder.getByText('Shipped the invoice PDF export and its tests.')).toBeVisible();
  await expect(founder.getByText('2 tasks · 6.5 hrs')).toBeVisible();
});

test('a founder replies to a blocker; only the owner gets it and can answer', async ({ browser }) => {
  const ananya = await (await browser.newContext()).newPage();
  await signIn(ananya, 'ananya@contracttocode.in');
  await expect(ananya.getByRole('heading', { name: 'Replies from founders' })).toBeVisible();
  await expect(ananya.getByText('Aarav Mehta')).toBeVisible(); // the sample reply
  await ananya.waitForTimeout(1000); // live connection starts after first paint

  const kavita = await (await browser.newContext()).newPage();
  await signIn(kavita, 'kavita@contracttocode.in');
  await kavita.getByRole('button', { name: 'Reply to Ananya Iyer' }).click();
  await kavita.getByLabel('Reply to Ananya Iyer').fill('I’ll get you the live Razorpay key by 3 PM.');
  await kavita.getByLabel('Reply to Ananya Iyer').press('Enter');
  await expect(kavita.getByText('Reply sent to Ananya')).toBeVisible();

  // Arrives live on Ananya's My day.
  await expect(ananya.getByText('I’ll get you the live Razorpay key by 3 PM.')).toBeVisible({ timeout: 10_000 });
  await ananya.getByRole('button', { name: 'Answer' }).click();
  await ananya.getByLabel('Reply to founders').fill('Thanks, I’ll test the webhook right after.');
  await ananya.getByRole('button', { name: 'Send' }).click();
  await expect(ananya.getByText('Reply sent to founders')).toBeVisible();
  // The thread lives under Blockers only (not repeated in the Developers group).
  await expect(kavita.getByText('Thanks, I’ll test the webhook right after.')).toBeVisible({ timeout: 10_000 });

  // A section-mate sees Ananya posted with a blocker, but not the blocker or the replies.
  const rohan = await (await browser.newContext()).newPage();
  await signIn(rohan, 'rohan@contracttocode.in');
  await rohan.goto('/sections/developers');
  const row = rohan.getByRole('listitem').filter({ hasText: 'Ananya Iyer' }).last();
  await expect(row.getByText('Blocker')).toBeVisible();
  await expect(rohan.getByText(/Razorpay/)).toHaveCount(0);
});

test('BDE cannot open the founder dashboard or the Developers section', async ({ page }) => {
  await signIn(page, 'vikram@contracttocode.in');
  await expect(page).toHaveURL(/\/my-day$/);
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/my-day$/);
  await page.goto('/sections/developers');
  await expect(page).toHaveURL(/\/sections\/bde$/);
  await expect(page.getByRole('heading', { name: 'Business Development (BDE)' })).toBeVisible();
  for (const path of ['/api/dashboard', '/api/dashboard/grid', '/api/dashboard/export.csv', '/api/sections/developers']) {
    const res = await page.request.get(path);
    expect(res.status(), path).toBe(403);
  }
});

test('founders can look at an earlier day and export it as CSV', async ({ page }) => {
  await signIn(page, 'aarav@contracttocode.in');
  await expect(page).toHaveURL(/\/dashboard$/);
  const picker = page.getByLabel('Show day');
  const today = await picker.inputValue();
  const y = new Date(`${today}T12:00:00Z`);
  y.setUTCDate(y.getUTCDate() - 1);
  const yesterday = y.toISOString().slice(0, 10);
  await picker.fill(yesterday);
  await expect(page).toHaveURL(new RegExp(`date=${yesterday}$`));
  await expect(page.getByRole('heading', { name: /people posted on/ })).toBeVisible();
  await expectAccessible(page, 'dashboard yesterday');

  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Export CSV' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toContain(yesterday);
  await expect(page.getByText(/Prepared CSV summary for/)).toBeVisible();
});

test('a founder’s reply shows as a count on My day until the person opens it', async ({ browser }) => {
  const text = `Offer 10%, not 15%. (${Date.now()})`; // unique, so the test can be repeated
  const sneha = await (await browser.newContext()).newPage();
  await signIn(sneha, 'sneha@contracttocode.in');
  await sneha.goto('/sections/bde');
  await sneha.waitForTimeout(1000); // live connection starts after first paint

  const founder = await (await browser.newContext()).newPage();
  await signIn(founder, 'aarav@contracttocode.in');
  await founder.getByRole('button', { name: 'Reply to Sneha Reddy' }).click();
  await founder.getByLabel('Reply to Sneha Reddy').fill(text);
  await founder.getByLabel('Reply to Sneha Reddy').press('Enter');
  await expect(founder.getByText('Reply sent to Sneha')).toBeVisible();

  const myDay = sneha.getByRole('link', { name: /My day \(1 new reply\)/ }).filter({ visible: true });
  await expect(myDay).toBeVisible({ timeout: 10_000 });
  await expectAccessible(sneha, 'section page with unread count');
  await myDay.click();
  await expect(sneha.getByText(text)).toBeVisible();
  await expect(sneha.getByRole('link', { name: /new repl/ })).toHaveCount(0);
});
