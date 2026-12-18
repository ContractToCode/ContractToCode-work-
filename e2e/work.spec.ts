import { expect, test } from '@playwright/test';
import { signIn } from './helpers.ts';

test.describe('Leads on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('a BDE adds a lead in under 15 seconds', async ({ page }) => {
    await signIn(page, 'vikram@contracttocode.in');
    await page.getByRole('link', { name: 'Leads' }).filter({ visible: true }).click();
    await expect(page.getByRole('heading', { name: 'Leads & clients' })).toBeVisible();
    const started = Date.now();
    await page.getByRole('button', { name: 'Add lead' }).first().tap();
    await page.getByLabel('Company or person').fill('Coorg Coffee Co.');
    await page.getByLabel('Phone').fill('+91 94480 11122');
    await page.getByRole('button', { name: 'Today' }).tap();
    await page.getByRole('button', { name: 'Add lead', exact: true }).last().tap();
    await expect(page.getByText('Added Coorg Coffee Co.')).toBeVisible();
    const took = Date.now() - started;
    expect(took, `quick add took ${took} ms`).toBeLessThan(15_000);
    // Stays open for the next one, focused on the company field.
    await expect(page.getByLabel('Company or person')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('link', { name: 'Coorg Coffee Co.', exact: true })).toBeVisible();
    await page.getByRole('tab', { name: /Follow up/ }).click();
    await expect(page.getByRole('link', { name: 'Coorg Coffee Co.', exact: true })).toBeVisible();
  });
});

test('closing a deal moves the lead to Clients and tells the developer', async ({ page, browser }) => {
  await signIn(page, 'sneha@contracttocode.in');
  await page.goto('/leads');
  await page.getByRole('button', { name: 'Close deal: Kaveri Logistics' }).click();
  const dialog = page.getByRole('dialog', { name: 'Close deal: Kaveri Logistics' });
  await dialog.getByLabel('Deal amount (₹)').fill('18,00,000');
  await dialog.getByLabel('Advance paid (₹)').fill('20,00,000');
  await dialog.getByLabel('Delivery date').fill('2027-03-31');
  await dialog.getByText('Karthik Nair').click(); // not Siddharth: people.spec resets his password
  await dialog.getByRole('button', { name: 'Mark as closed' }).click();
  await expect(dialog.getByText('Advance can’t be more than the deal.')).toBeVisible();
  await dialog.getByLabel('Advance paid (₹)').fill('6,00,000');
  await dialog.getByRole('button', { name: 'Mark as closed' }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole('tab', { name: /Clients/ }).click();
  await expect(page.getByRole('link', { name: 'Kaveri Logistics', exact: true })).toBeVisible();

  const dev = await browser.newPage();
  await signIn(dev, 'karthik@contracttocode.in');
  await expect(dev.getByRole('link', { name: /My clients \(1 new client\)/ }).filter({ visible: true }).first()).toBeVisible();
  await dev.goto('/leads');
  await expect(dev.getByRole('link', { name: 'Kaveri Logistics', exact: true })).toBeVisible();
  await dev.close();
});

test('tasks: create, assign, drag to Doing, and the assignee sees it', async ({ page, browser }) => {
  await signIn(page, 'kavita@contracttocode.in');
  await page.goto('/tasks');
  await page.getByRole('button', { name: 'New task' }).click();
  const dialog = page.getByRole('dialog', { name: 'New task' });
  await dialog.getByLabel('Title').fill('Prepare Saffron Stays estimate');
  await dialog.getByLabel('Assignee').selectOption({ label: 'Karthik Nair · Developers' });
  await dialog.getByLabel('Priority').selectOption('high');
  await dialog.getByRole('button', { name: 'Add task' }).click();
  await expect(dialog).toBeHidden();
  const todo = page.getByRole('region', { name: /^To do/ });
  const doing = page.getByRole('region', { name: /^Doing/ });
  const row = todo.getByRole('button', { name: /Prepare Saffron Stays estimate/ });
  await expect(row).toBeVisible();
  await row.dragTo(doing.getByRole('heading', { name: /Doing/ }));
  await expect(doing.getByRole('button', { name: /Prepare Saffron Stays estimate/ })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('region', { name: /^Doing/ }).getByRole('button', { name: /Prepare Saffron Stays estimate/ })).toBeVisible();

  const karthik = await browser.newPage();
  await signIn(karthik, 'karthik@contracttocode.in');
  await karthik.goto('/tasks');
  await karthik.getByRole('tab', { name: /^Mine/ }).click();
  await expect(karthik.getByRole('button', { name: /Prepare Saffron Stays estimate/ })).toBeVisible();
  await karthik.close();
});

test('a BDE never sees Developer tasks or calendar events', async ({ page }) => {
  await signIn(page, 'priya@contracttocode.in');
  await page.goto('/tasks');
  await expect(page.getByRole('heading', { name: 'Tasks board' })).toBeVisible();
  await expect(page.getByText('Load test tenant isolation queries')).toHaveCount(0);
  await expect(page.getByText('Developers ·')).toHaveCount(0);
  await page.goto('/calendar');
  await expect(page.getByText('Kaveri retainer call').filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByText('FinServe PR review')).toHaveCount(0);
  await expect(page.getByText('RBAC review')).toHaveCount(0);
  const res = await page.request.get('/api/tasks?section=developers');
  expect((await res.json()).tasks).toEqual([]);
});

test('calendar: add an event and find it in week and month view', async ({ page }) => {
  await signIn(page, 'rohan@contracttocode.in');
  await page.goto('/calendar');
  await page.getByRole('button', { name: 'New event' }).click();
  const dialog = page.getByRole('dialog', { name: 'New team event' });
  await dialog.getByLabel('Title').fill('Sprint planning');
  await dialog.getByLabel('Starts (IST)').fill('11:00');
  await dialog.getByLabel('Ends (IST)').fill('12:00');
  await expect(dialog.getByLabel('Calendar')).toHaveValue('developers');
  await dialog.getByRole('button', { name: 'Add to calendar' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('button', { name: /Sprint planning/ })).toBeVisible();
  await page.getByRole('button', { name: /Sprint planning/ }).click();
  await expect(page.getByRole('dialog', { name: 'Sprint planning' })).toContainText('Developers');
  await page.getByRole('button', { name: 'Edit event' }).click();
  await page.getByRole('button', { name: 'Delete event' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByRole('button', { name: /Sprint planning/ })).toHaveCount(0);
});
