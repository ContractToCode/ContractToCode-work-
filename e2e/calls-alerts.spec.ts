import { expect, test, type Browser, type Page } from '@playwright/test';
import { hasLivekit } from '../scripts/livekit.mjs';
import { expectAccessible, settle, signIn } from './helpers.ts';
import { hangUp, inCall, post } from './calls.helpers.ts';

// Ringing calls, message pop-ups, sounds and unread marks.
test.skip(!hasLivekit(), 'needs the LiveKit test server in .tools/livekit');
test.setTimeout(90_000);
test.afterEach(async ({ browser }) => hangUp(browser));

const OUT = 'screenshots/alerts';
type Heard = { loop: boolean; seconds: number; stopped: boolean };

/** Signed in on a page, with every sound the page really starts written down. */
async function listener(browser: Browser, who: string, path = '/tasks', width = 1440): Promise<Page> {
  const context = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 900 } });
  await context.addInitScript(() => {
    const heard: { loop: boolean; seconds: number; stopped: boolean }[] = [];
    Object.assign(window, { heard });
    const proto = AudioBufferSourceNode.prototype;
    const { start, stop } = AudioScheduledSourceNode.prototype;
    const mine = new WeakMap<AudioScheduledSourceNode, (typeof heard)[number]>();
    proto.start = function (...args) {
      const entry = { loop: this.loop, seconds: this.buffer?.duration ?? 0, stopped: false };
      heard.push(entry);
      mine.set(this, entry);
      return start.apply(this, args as []);
    };
    proto.stop = function (...args) {
      const entry = mine.get(this);
      if (entry) entry.stopped = true;
      return stop.apply(this, args as []);
    };
  });
  const page = await context.newPage();
  await signIn(page, `${who}@contracttocode.in`);
  await page.goto(path);
  await settle(page);
  await page.mouse.click(2, 400); // browsers stay silent until the first click
  await page.waitForTimeout(500);
  return page;
}
const heard = (page: Page) => page.evaluate(() => (window as unknown as { heard: Heard[] }).heard);
const card = (page: Page) => page.getByRole('alertdialog');

async function openDm(page: Page, name: string): Promise<string> {
  const { body } = await post(page, '/chat/dm', {
    userId: await page.evaluate(async (n) => {
      const r = (await (await fetch('/api/chat/people')).json()) as {
        people: { id: string; name: string }[];
      };
      return r.people.find((p) => p.name === n)!.id;
    }, name),
  });
  return (body as unknown as { channel: { id: string } }).channel.id;
}
async function call(page: Page, id: string) {
  await page.goto(`/call/${id}`);
  await page.getByRole('button', { name: 'Start call' }).click();
  await inCall(page);
}

for (const width of [1440, 768, 390]) {
  test(`a direct call rings, and Answer connects you (${width}px)`, async ({ browser }) => {
    const priya = await listener(browser, 'priya', '/chat');
    const vikram = await listener(browser, 'vikram', '/tasks', width);
    const id = await openDm(priya, 'Vikram Joshi');
    await call(priya, id);

    await expect(card(vikram)).toBeVisible();
    await expect(card(vikram)).toContainText('Priya Nair');
    await expect(card(vikram)).toContainText('is calling you');
    await expect(priya.getByText('Ringing Vikram Joshi…')).toBeVisible();
    await expect.poll(() => heard(vikram)).toEqual([expect.objectContaining({ loop: true, stopped: false })]);
    expect((await heard(vikram))[0]!.seconds).toBeGreaterThan(5); // the ringtone, not the message sound
    await expect.poll(() => vikram.title()).toContain('Incoming call · Priya Nair');
    expect(await heard(priya)).toEqual([]); // the caller's own Hub stays quiet
    await expectAccessible(vikram, `incoming call @${width}`);
    await vikram.screenshot({ path: `${OUT}/incoming-call@${width}.png` });

    await card(vikram).getByRole('button', { name: 'Answer' }).click();
    await inCall(vikram);
    await expect(card(vikram)).toHaveCount(0);
    expect((await heard(vikram))[0]!.stopped).toBe(true);
    await expect(priya.getByText(/2 in call/)).toBeVisible();
    await expect(priya.getByText('Ringing Vikram Joshi…')).toHaveCount(0);
  });
}

test('Decline: the caller is told, and your other tab stops ringing too', async ({ browser }) => {
  const priya = await listener(browser, 'priya', '/chat');
  const vikram = await listener(browser, 'vikram');
  const second = await vikram.context().newPage();
  await second.goto('/calendar');
  await settle(second);
  const id = await openDm(priya, 'Vikram Joshi');
  await call(priya, id);
  await expect(card(vikram)).toBeVisible();
  await expect(card(second)).toBeVisible();
  await card(vikram).getByRole('button', { name: 'Decline' }).click();
  await expect(card(vikram)).toHaveCount(0);
  await expect(card(second)).toHaveCount(0);
  await expect(priya.getByText('Vikram Joshi can’t talk right now.')).toBeVisible();
  await priya.screenshot({ path: `${OUT}/caller-declined@1440.png` });
  // Declined isn't missed.
  await priya.getByRole('button', { name: 'Leave call' }).click();
  await expect(vikram.getByText('Call is live')).toHaveCount(0);
  await expect(vikram.getByText('Missed call')).toHaveCount(0);
});

test('a call that ends before you answer leaves “Missed call” with Call back', async ({ browser }) => {
  const priya = await listener(browser, 'priya', '/chat');
  const vikram = await listener(browser, 'vikram');
  const id = await openDm(priya, 'Vikram Joshi');
  await call(priya, id);
  await expect(card(vikram)).toBeVisible();
  await card(vikram).getByRole('button', { name: 'Silence the ringtone' }).click();
  expect((await heard(vikram))[0]!.stopped).toBe(true);
  await expect(card(vikram)).toBeVisible(); // silent, but still there
  await priya.getByRole('button', { name: 'Leave call' }).click();
  await expect(card(vikram)).toHaveCount(0);
  await expect(vikram.getByText('Missed call')).toBeVisible();
  await expectAccessible(vikram, 'missed call');
  await vikram.screenshot({ path: `${OUT}/missed-call@1440.png` });
  await vikram.getByRole('button', { name: 'Call back' }).click();
  await inCall(vikram);
  await expect(card(priya)).toContainText('Vikram Joshi');
});

test('a section call rings only for that section; Not now leaves the green bar', async ({ browser }) => {
  const rohan = await listener(browser, 'rohan', '/chat');
  const ananya = await listener(browser, 'ananya');
  const priya = await listener(browser, 'priya');
  await rohan.getByRole('link', { name: /#developers/ }).click();
  await rohan.getByRole('button', { name: 'Start call' }).click();
  await inCall(rohan);
  await expect(card(ananya)).toContainText('started a call in #developers');
  await ananya.screenshot({ path: `${OUT}/incoming-section-call@1440.png` });
  await card(ananya).getByRole('button', { name: 'Not now' }).click();
  await expect(ananya.getByText('Call is live in #developers')).toBeVisible();
  await expect(card(priya)).toHaveCount(0);
  expect(await heard(priya)).toEqual([]);
});

for (const width of [1440, 390]) {
  test(`a message pops up with a sound, and unread is easy to see (${width}px)`, async ({ browser }) => {
    const rohan = await listener(browser, 'rohan', '/chat');
    const ananya = await listener(browser, 'ananya', '/tasks', width);
    const id = await openDm(rohan, 'Ananya Iyer');
    const say = (text: string) =>
      post(rohan, `/chat/${id}/messages`, { text, clientId: crypto.randomUUID() });
    const text = `Can you review the webhook change ${Date.now()}?`;
    await say(text);

    const popup = ananya.getByRole('region', { name: 'New messages and missed calls' });
    await expect(popup).toContainText('Rohan Kulkarni');
    await expect(popup).toContainText(text);
    await expect.poll(async () => (await heard(ananya)).filter((x) => !x.loop)).toHaveLength(1);
    await expect(ananya).toHaveTitle(/^\(\d+\) Tasks board · Team Hub$/);
    await expectAccessible(ananya, `message pop-up @${width}`);
    await ananya.screenshot({ path: `${OUT}/message@${width}.png` });

    // The list shows which chats are unread; opening one shows where the new messages start.
    const nav = ananya.getByRole('navigation', { name: 'Main' }).filter({ visible: true });
    await nav.getByRole('link', { name: /^Chat/ }).click();
    await expect(ananya.getByRole('link', { name: /Rohan Kulkarni.*unread message/ })).toBeVisible();
    await settle(ananya);
    await expectAccessible(ananya, `unread list @${width}`);
    await ananya.screenshot({ path: `${OUT}/unread-list@${width}.png` });
    await ananya.getByRole('link', { name: /Rohan Kulkarni.*unread message/ }).click();
    await expect(ananya.getByText('1 new message', { exact: true })).toBeVisible();
    await expect(popup).not.toContainText(text);
    await settle(ananya);
    await ananya.screenshot({ path: `${OUT}/new-messages-line@${width}.png` });

    // In the open chat a message just appears: no pop-up, no sound.
    const before = (await heard(ananya)).length;
    await say('And one more thing.');
    await expect(ananya.getByRole('log')).toContainText('And one more thing.');
    await ananya.waitForTimeout(500);
    expect((await heard(ananya)).length).toBe(before);
    await expect(popup).not.toContainText('And one more thing.');
  });
}

test('sounds can be turned off, and the choice is remembered', async ({ browser }) => {
  const ananya = await listener(browser, 'ananya', '/account');
  const sound = ananya.getByRole('switch', { name: 'Sound for new messages' });
  await expect(sound).toHaveAttribute('aria-checked', 'true');
  await ananya.getByRole('button', { name: 'Play: Sound for new messages' }).click();
  await expect.poll(async () => (await heard(ananya)).length).toBe(1);
  await sound.click();
  await expectAccessible(ananya, 'sound settings');
  await ananya.screenshot({ path: `${OUT}/settings@1440.png`, fullPage: true });
  await ananya.goto('/tasks');
  await settle(ananya);
  await ananya.mouse.click(2, 400);
  const rohan = await listener(browser, 'rohan', '/chat');
  const id = await openDm(rohan, 'Ananya Iyer');
  await post(rohan, `/chat/${id}/messages`, { text: 'Quiet please', clientId: crypto.randomUUID() });
  await expect(ananya.getByRole('region', { name: 'New messages and missed calls' })).toContainText(
    'Quiet please',
  );
  await ananya.waitForTimeout(500);
  expect(await heard(ananya)).toEqual([]);
});
