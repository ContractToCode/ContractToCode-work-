import { expect, test } from '@playwright/test';
import { hasLivekit } from '../scripts/livekit.mjs';
import { channelId, hangUp, inCall, join, notNow, person, post, videoPlays } from './calls.helpers.ts';
import { expectAccessible, signIn } from './helpers.ts';

// Real calls: several browsers, a real LiveKit server on this computer, made-up cameras and microphones.
test.skip(!hasLivekit(), 'needs the LiveKit test server in .tools/livekit');
test.setTimeout(90_000);

test.afterEach(async ({ browser }) => {
  await hangUp(browser);
  // The next test starts with no one in a call.
  const page = await person(browser, 'aarav');
  await expect
    .poll(() => page.evaluate(async () => (await (await fetch('/api/calls')).json()).calls.length), {
      timeout: 40_000,
    })
    .toBe(0);
  await page.context().close();
});

test('start a call from chat, join from the green bar, see and hear each other', async ({ browser }) => {
  const rohan = await person(browser, 'rohan');
  const ananya = await person(browser, 'ananya');
  await ananya.goto('/tasks');
  await rohan.goto('/chat');
  await rohan.getByRole('link', { name: /#developers/ }).click();
  await rohan.getByRole('button', { name: 'Start call' }).click();
  await inCall(rohan);

  await notNow(ananya);
  const bar = ananya.getByText('Call is live in #developers · 1 person');
  await expect(bar).toBeVisible();
  await ananya.getByRole('button', { name: 'Join the call in #developers' }).click();
  await inCall(ananya);
  const people = (p: typeof rohan) => p.getByRole('list', { name: 'People' }).getByRole('listitem');
  await expect(people(rohan)).toHaveCount(2);
  await expect(people(ananya)).toHaveCount(2);

  // Sound: Rohan's microphone is being played in Ananya's browser.
  await expect
    .poll(() =>
      ananya.evaluate(() => {
        const a = document.querySelector<HTMLAudioElement>('#call-sound audio');
        return Boolean(
          a && !a.paused && (a.srcObject as MediaStream).getAudioTracks()[0]?.readyState === 'live',
        );
      }),
    )
    .toBe(true);

  await expect(people(ananya).filter({ hasText: 'Speaking' })).not.toHaveCount(0, { timeout: 15_000 });

  // Video: off until chosen, then it moves on the other side.
  await expect(ananya.locator('video')).toHaveCount(0);
  await rohan.getByRole('button', { name: 'Start video' }).click();
  await expect(rohan.getByRole('button', { name: 'Stop video' })).toBeVisible();
  await videoPlays(ananya);
  await rohan.getByRole('button', { name: 'Stop video' }).click();
  await expect(ananya.locator('video')).toHaveCount(0);

  // Mute shows on the other side.
  await rohan.getByRole('button', { name: 'Mute' }).click();
  await expect(rohan.getByRole('button', { name: 'Unmute' })).toBeVisible();
  await expect(people(ananya).filter({ hasText: 'Rohan Kulkarni' })).toContainText('Muted');

  await rohan.getByRole('button', { name: 'Leave call' }).click();
  await expect(rohan).toHaveURL(/\/chat\//);
  await expect(people(ananya)).toHaveCount(1);
  await expect(rohan.getByRole('button', { name: 'Join live call' })).toBeVisible(); // Ananya is still in it
  await ananya.getByRole('button', { name: 'Leave call' }).click();
  await expect(rohan.getByRole('button', { name: 'Start call' })).toBeVisible();
});

test('the call goes on in a small window while you use other pages', async ({ browser }) => {
  const rohan = await person(browser, 'rohan');
  await rohan.goto('/tasks');
  await rohan.getByRole('link', { name: 'Sections' }).click();
  await rohan.getByRole('button', { name: 'Start section call' }).click();
  await inCall(rohan);
  const karthik = await person(browser, 'karthik');
  await join(karthik, 'developers');
  await karthik.getByRole('button', { name: 'Start video' }).click();

  await rohan.getByRole('link', { name: 'Back to Hub' }).click();
  await expect(rohan).toHaveURL(/\/sections\/developers/);
  const mini = rohan.getByRole('region', { name: 'Call in #developers' });
  await expect(mini).toBeVisible();
  await rohan.getByRole('link', { name: 'Tasks' }).click();
  await rohan.getByRole('link', { name: 'Calendar' }).click();
  await expect(mini).toContainText('Karthik N.');
  await videoPlays(rohan);
  await expect(rohan.getByText('Call is live in')).toHaveCount(0); // no Join bar for the call you're in
  await expect(rohan.getByRole('region', { name: 'In calls right now' })).toContainText('Rohan, Karthik');
  await expectAccessible(rohan, 'floating call window');

  await mini.getByRole('button', { name: 'Mute' }).click();
  await expect(mini.getByRole('button', { name: 'Unmute' })).toBeVisible();
  await mini.getByRole('link', { name: 'Open the call in #developers' }).click();
  await inCall2(rohan);
  await rohan.goBack();
  await mini.getByRole('button', { name: 'Leave call' }).click();
  await expect(mini).toHaveCount(0);
  await expect(rohan.getByText('Call is live in #developers · 1 person')).toBeVisible();

  async function inCall2(p: typeof rohan) {
    await expect(
      p.getByRole('group', { name: 'Call controls' }).getByRole('button', { name: 'Unmute' }),
    ).toBeVisible();
    await expect(p.getByText(/2 in call/)).toBeVisible();
  }
});

test('pop out: the call gets its own small window, or the floating one where browsers can’t', async ({
  browser,
}) => {
  const rohan = await person(browser, 'rohan');
  await rohan.goto('/tasks');
  await join(rohan, 'developers');
  const can = await rohan.evaluate(() => 'documentPictureInPicture' in window);
  await rohan.getByRole('button', { name: 'Pop out window' }).click();
  const small = () =>
    rohan.evaluate(() => {
      const w = (window as { documentPictureInPicture?: { window: Window | null } }).documentPictureInPicture
        ?.window;
      const box = w?.document.querySelector('section');
      return box ? { text: box.textContent, styled: w!.getComputedStyle(box).display === 'flex' } : null;
    });
  const floating = rohan.getByRole('region', { name: 'Call in #developers' });
  await expect.poll(async () => Boolean(await small()) || (await floating.isVisible())).toBe(true);
  const own = await small();
  console.log('pop-out window supported here:', can, own);
  if (own) {
    await expect.poll(async () => (await small())?.styled).toBe(true);
    await rohan.getByRole('link', { name: 'Back to Hub' }).click();
    await expect(floating).toHaveCount(0); // it's in its own window, not in both places
    await rohan.evaluate(() =>
      (
        window as unknown as { documentPictureInPicture: { window: Window } }
      ).documentPictureInPicture.window.close(),
    );
  }
  await expect(floating).toBeVisible();
});

test('alone in a call for 15 minutes: it ends and says why', async ({ browser }) => {
  const karthik = await person(browser, 'karthik');
  const rohan = await person(browser, 'rohan');
  // Only the 15-minute timer runs short (5 s); moving the whole clock would break LiveKit's own heartbeat.
  await rohan.addInitScript(() => {
    const later = window.setTimeout.bind(window);
    window.setTimeout = ((fn: () => void, ms?: number, ...rest: unknown[]) =>
      later(fn, ms === 15 * 60_000 ? 5000 : ms, ...rest)) as typeof window.setTimeout;
  });
  const id = await join(karthik, 'developers');
  await rohan.goto(`/call/${id}`);
  await rohan.getByRole('button', { name: 'Join call' }).click();
  await inCall(rohan);
  await rohan.waitForTimeout(6000); // with someone else there, nothing happens
  await expect(rohan.getByText(/2 in call/)).toBeVisible();
  await karthik.getByRole('button', { name: 'Leave call' }).click();
  await expect(rohan.getByText(/1 in call/)).toBeVisible();
  await expect(rohan.getByText(/you were alone in it for 15 minutes/)).toBeVisible({ timeout: 10_000 });
  await expect(karthik.getByRole('button', { name: 'Start call' })).toBeVisible();
});

test('leaving while the browser still asks for the camera switches it straight off', async ({ browser }) => {
  const rohan = await person(browser, 'rohan');
  await rohan.addInitScript(() => {
    const ask = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    const w = window as unknown as { answer: () => void; given: MediaStream | null };
    w.given = null;
    navigator.mediaDevices.getUserMedia = async (c) => {
      if (!c?.video) return ask(c);
      await new Promise<void>((r) => (w.answer = r));
      return (w.given = await ask(c));
    };
  });
  await join(rohan, 'developers');
  await rohan.getByRole('button', { name: 'Start video' }).click();
  await expect
    .poll(() => rohan.evaluate(() => typeof (window as unknown as { answer?: unknown }).answer))
    .toBe('function');
  await rohan.getByRole('button', { name: 'Leave call' }).click();
  await rohan.evaluate(() => (window as unknown as { answer: () => void }).answer());
  await expect
    .poll(
      () =>
        rohan.evaluate(() =>
          (window as unknown as { given: MediaStream | null }).given?.getTracks().map((x) => x.readyState),
        ),
      { timeout: 3000 },
    )
    .toEqual(['ended']);
});

test('joining from the green bar on the call’s own page: Back to Hub still goes somewhere', async ({
  browser,
}) => {
  const rohan = await person(browser, 'rohan');
  const id = await join(rohan, 'developers');
  const ananya = await person(browser, 'ananya');
  await ananya.goto(`/call/${id}`);
  await ananya.getByRole('button', { name: 'Join the call in #developers' }).click();
  await inCall(ananya);
  await ananya.getByRole('link', { name: 'Back to Hub' }).click();
  await expect(ananya).toHaveURL(new RegExp(`/chat/${id}`));
});

test('share your screen with the others', async ({ browser }) => {
  const rohan = await person(browser, 'rohan');
  const ananya = await person(browser, 'ananya');
  await join(rohan, 'developers');
  await join(ananya, 'developers');
  await rohan.getByRole('button', { name: 'Share screen' }).click();
  await expect(rohan.getByText('You’re sharing your screen')).toBeVisible();
  await expect(ananya.getByText('Rohan Kulkarni’s screen')).toBeVisible();
  await videoPlays(ananya);
  await rohan.getByRole('button', { name: 'Stop sharing' }).click();
  await expect(ananya.getByText('Rohan Kulkarni’s screen')).toHaveCount(0);
});

test('a BDE can’t see or join a developers call, even with its address', async ({ browser }) => {
  const rohan = await person(browser, 'rohan');
  const id = await join(rohan, 'developers');
  const priya = await person(browser, 'priya');
  await expect(priya.getByText('Call is live')).toHaveCount(0);
  await priya.goto(`/call/${id}`);
  await expect(priya.getByText('This call isn’t available')).toBeVisible();
  expect((await post(priya, `/calls/${id}/token`)).status).toBe(404);
  expect(await priya.evaluate(async () => (await (await fetch('/api/calls')).json()).calls)).toEqual([]);
});

test('deactivating someone puts them out of the call at once, and their pass stops working', async ({
  browser,
}) => {
  const aarav = await person(browser, 'aarav');
  const email = `call-test-${Date.now()}@contracttocode.in`;
  const added = await post(aarav, '/people', { name: 'Tara Test', email, role: 'developer' });
  const { person: tara, tempPassword } = added.body as unknown as {
    person: { id: string };
    tempPassword: string;
  };
  const page = await (await browser.newContext()).newPage();
  await signIn(page, email, tempPassword);
  await page.getByLabel('New password', { exact: true }).fill('a-new-test-password-1');
  await page.getByLabel('Confirm new password').fill('a-new-test-password-1');
  await page
    .getByRole('button', { name: /password/i })
    .last()
    .click();
  await page.waitForURL(/my-day/);

  const ticket = page.waitForResponse((r) => r.url().endsWith('/token'));
  const dev = await join(page, 'developers');
  const oldPass = (await (await ticket).json()) as object;
  const rohan = await person(browser, 'rohan');
  await join(rohan, 'developers');
  await expect(rohan.getByText(/2 in call/)).toBeVisible();

  const start = Date.now();
  expect((await post(aarav, `/people/${tara.id}/deactivate`)).status).toBe(200);
  await expect(rohan.getByText(/1 in call/)).toBeVisible({ timeout: 3000 });
  console.log(`removed from the call after ${Date.now() - start} ms`);
  await expect(page).toHaveURL(/login/);
  expect(await page.evaluate(() => document.querySelectorAll('#call-sound audio').length)).toBe(0);

  // Someone gets hold of that pass within its two minutes and uses it: thrown out as they connect.
  const thief = await person(browser, 'karthik');
  await thief.route('**/api/calls/*/token', (route) => route.fulfill({ json: oldPass }));
  await thief.goto(`/call/${dev}`);
  await thief.getByRole('button', { name: 'Join call' }).click();
  await expect(thief.getByText(/no longer in this call|didn’t connect/)).toBeVisible({ timeout: 10_000 });
  await expect(rohan.getByText(/1 in call/)).toBeVisible();
});

test('joining from a second tab moves the call there', async ({ browser }) => {
  const first = await person(browser, 'rohan');
  await join(first, 'developers');
  const second = await first.context().newPage();
  await second.goto('/tasks');
  await join(second, 'developers');
  await expect(
    first.getByText('You joined this call from another tab or device, so it ended here.'),
  ).toBeVisible();
  await expect(second.getByText(/1 in call/)).toBeVisible();
});

test('a blocked microphone is explained, and you can still listen', async ({ browser }) => {
  const rohan = await person(browser, 'rohan');
  await rohan.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('no', 'NotAllowedError'));
  });
  const id = await channelId(rohan, 'developers');
  await rohan.goto(`/call/${id}`);
  await rohan.getByRole('button', { name: 'Start call' }).click();
  await expect(rohan.getByText('Your browser is blocking the microphone.')).toBeVisible({ timeout: 15_000 });
  await expect(rohan.getByRole('button', { name: 'Unmute' })).toBeVisible();
  await expect(rohan.getByText(/1 in call/)).toBeVisible();
  await expectAccessible(rohan, 'blocked microphone');
});

test('a direct call is private, and signing out ends it', async ({ browser }) => {
  const priya = await person(browser, 'priya');
  const vikramId = await priya.evaluate(async () => {
    const { people } = await (await fetch('/api/chat/people')).json();
    return people.find((p: { name: string }) => p.name === 'Vikram Joshi').id as string;
  });
  const dm = (await post(priya, '/chat/dm', { userId: vikramId })).body as unknown as {
    channel: { id: string };
  };
  await priya.goto(`/call/${dm.channel.id}`);
  await priya.getByRole('button', { name: 'Start call' }).click();
  await inCall(priya);
  const vikram = await person(browser, 'vikram', { width: 390, height: 844 });
  await notNow(vikram);
  await expect(vikram.getByText('Call is live with Priya Nair')).toBeVisible();
  const aarav = await person(browser, 'aarav');
  await expect(aarav.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(aarav.getByText('Call is live')).toHaveCount(0);
  await priya.getByRole('link', { name: 'Back to Hub' }).click();
  await priya.getByRole('button', { name: 'Sign out' }).click();
  await expect(priya).toHaveURL(/login/);
  await expect(vikram.getByText('Call is live with Priya Nair')).toHaveCount(0, { timeout: 5000 });
});
