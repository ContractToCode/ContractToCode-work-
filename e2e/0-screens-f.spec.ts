import { expect, test, type Page } from '@playwright/test';
import { hasLivekit } from '../scripts/livekit.mjs';
import { channelId, hangUp, join, person, post, videoPlays } from './calls.helpers.ts';
import { expectAccessible, settle } from './helpers.ts';

test.skip(!hasLivekit(), 'needs the LiveKit test server in .tools/livekit');
test.setTimeout(240_000);

const SIZES = [
  [1440, 900],
  [768, 1024],
  [390, 844],
] as const;

async function shoot(page: Page, name: string) {
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height });
    await settle(page);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      `${name}@${width} overflows`,
    ).toBe(true);
    await page.screenshot({ path: `screenshots/stage-f/${name}@${width}.png` });
    await expectAccessible(page, `${name}@${width}`);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
}

test('call screens', async ({ browser }) => {
  const aarav = await person(browser, 'aarav');
  const dev = await channelId(aarav, 'developers');
  await aarav.goto(`/call/${dev}`);
  await expect(aarav.getByRole('button', { name: 'Start call' })).toBeVisible();
  await shoot(aarav, 'call-lobby-empty');

  const rohan = await person(browser, 'rohan');
  await join(rohan, 'developers');
  await shoot(rohan, 'call-1-person');
  const ananya = await person(browser, 'ananya');
  await join(ananya, 'developers');
  await ananya.getByRole('button', { name: 'Start video' }).click();
  await videoPlays(rohan);
  await shoot(rohan, 'call-2-people');

  // Someone not in the call: Join bar, chat header, calendar, section page.
  await post(aarav, `/calls/${dev}/decline`); // the incoming call has its own screenshots
  await aarav.goto('/tasks');
  await expect(aarav.getByText('Call is live in #developers · 2 people')).toBeVisible();
  await shoot(aarav, 'join-bar-tasks');
  await aarav.goto(`/chat/${dev}`);
  await expect(aarav.getByText('Live call active')).toBeVisible();
  await shoot(aarav, 'join-bar-chat');
  await aarav.goto('/calendar');
  await expect(aarav.getByRole('region', { name: 'In calls right now' })).toContainText('Rohan, Ananya');
  await shoot(aarav, 'calendar-in-calls');
  await aarav.goto('/sections/developers');
  await expect(aarav.getByRole('button', { name: 'Join section call' })).toBeVisible();
  await shoot(aarav, 'section');
  await aarav.goto('/account');
  await expect(aarav.getByText(/of 5,000 free minutes/)).toBeVisible();
  await shoot(aarav, 'account-minutes');

  await join(aarav, 'developers');
  const others = [];
  for (const who of ['meera', 'siddharth', 'karthik']) {
    const p = await person(browser, who);
    await join(p, 'developers');
    others.push(p);
  }
  await others[0]!.getByRole('button', { name: 'Mute' }).click();
  await expect(rohan.getByRole('list', { name: 'People' }).getByRole('listitem')).toHaveCount(6);
  await shoot(rohan, 'call-6-people');
  await aarav.getByRole('button', { name: 'Share screen' }).click();
  await expect(rohan.getByText('Aarav Mehta’s screen')).toBeVisible();
  await videoPlays(rohan);
  await shoot(rohan, 'call-screen-share');
  await aarav.getByRole('button', { name: 'Stop sharing' }).click();

  await rohan.getByRole('link', { name: 'Back to Hub' }).click();
  await expect(rohan.getByRole('region', { name: 'Call in #developers' })).toBeVisible();
  await shoot(rohan, 'floating-chat');

  await hangUp(browser);
});

/** Full calls with made-up people: 15 tiles, long names, muted, speaking, weak connection, reconnecting. */
test('a call with 15 people', async ({ page }) => {
  const id = '0123456789abcdef01234567';
  const me = {
    id: 'p0',
    name: 'Aarav Mehta',
    email: 'a@x.in',
    role: 'founder',
    section: 'founders',
    mustChangePassword: false,
    csrfToken: 'x',
  };
  const channel = {
    id,
    kind: 'company',
    section: null,
    name: 'all-hands',
    with: null,
    memberCount: 15,
    unread: 0,
    last: null,
  };
  const replies: Record<string, object> = {
    '/api/auth/me': { me },
    '/api/chat': { channels: [channel] },
    '/api/calls': { enabled: true, calls: [] },
    '/api/notifications': { notifications: [], unread: 0 },
  };
  await page.route('**/socket.io/**', (r) => r.abort());
  await page.route('**/api/**', (r) => {
    const body = replies[new URL(r.request().url()).pathname];
    return body
      ? r.fulfill({ json: body })
      : r.fulfill({ status: 404, json: { error: { code: 'NOT_FOUND', message: 'x' } } });
  });
  await page.goto(`http://localhost:5174/call/${id}`);
  await expect(page.getByRole('button', { name: 'Start call' })).toBeVisible();
  const show = (count: number, status: string) =>
    page.evaluate(
      async ([n, st, cid]) => {
        const path = '/src/features/calls/store.ts';
        const { setCall } = (await import(
          /* @vite-ignore */ path
        )) as typeof import('../client/src/features/calls/store.ts');
        const sections = ['developers', 'bde', 'founders'] as const;
        const names = [
          'Rohan Kulkarni',
          'Venkata Subrahmanyam Lakshminarayana Chandrasekharan',
          'Priya Nair',
          'Aarav Mehta',
          'Li Na',
        ];
        setCall({
          status: st as 'live',
          channel: { id: cid, kind: 'company', section: null, name: 'all-hands' },
          startedAt: Date.now() - 3_723_000,
          mic: true,
          people: Array.from({ length: n }, (_, i) => ({
            id: `p${i}`,
            name: names[i % names.length]!,
            section: sections[i % 3]!,
            isMe: i === n - 1,
            speaking: i === 1,
            mic: i % 4 !== 2,
            weak: i === 3,
            camera: null,
            screen: null,
          })),
        });
      },
      [count, status, id] as const,
    );
  await show(15, 'live');
  await expect(page.getByRole('list', { name: 'People' }).getByRole('listitem')).toHaveCount(15);
  await shoot(page, 'call-15-people');
  await show(3, 'reconnecting');
  await expect(page.getByText('Your connection dropped.')).toBeVisible();
  await shoot(page, 'call-reconnecting');
});

test('founders are warned on the dashboard from 80% of the month’s minutes', async ({ browser }) => {
  const aarav = await person(browser, 'aarav');
  await expect(aarav.getByText(/of 5,000 free/)).toHaveCount(0); // nothing to warn about yet
  await aarav.route('**/api/calls/usage', (r) =>
    r.fulfill({ json: { enabled: true, usage: { minutes: 4100, limit: 5000, warn: true } } }),
  );
  await aarav.goto('/dashboard');
  await expect(aarav.getByText(/4,100/)).toBeVisible();
  await shoot(aarav, 'dashboard-minutes-warning');
});
