import { expect, type Browser, type Page } from '@playwright/test';
import { signIn } from './helpers.ts';

export async function person(
  browser: Browser,
  who: string,
  viewport = { width: 1440, height: 900 },
): Promise<Page> {
  const page = await (await browser.newContext({ viewport })).newPage();
  await signIn(page, `${who}@contracttocode.in`);
  return page;
}

/** Opens a channel's call page and joins from there. */
export async function join(page: Page, channel: string): Promise<string> {
  const id = await channelId(page, channel);
  await page.goto(`/call/${id}`);
  await page.getByRole('button', { name: /^(Join|Start) call$/ }).click();
  await inCall(page);
  return id;
}

export async function inCall(page: Page) {
  await expect(page.getByRole('group', { name: 'Call controls' })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/in call ·/)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('button', { name: 'Mute' })).not.toHaveAttribute('aria-disabled', 'true');
}

export async function channelId(page: Page, name: string): Promise<string> {
  return page.evaluate(async (n) => {
    const { channels } = (await (await fetch('/api/chat')).json()) as {
      channels: { id: string; name: string }[];
    };
    return channels.find((c) => c.name === n)?.id ?? '';
  }, name);
}

/** Closes everyone's browser the way people do: leaving the page first, which ends their call straight away. */
export async function hangUp(browser: Browser) {
  for (const c of browser.contexts()) {
    for (const p of c.pages()) await p.goto('about:blank').catch(() => undefined);
    await c.close();
  }
}

/** Puts the incoming-call card away: the green bar is underneath. */
export async function notNow(page: Page) {
  const card = page.getByRole('alertdialog');
  await card.getByRole('button', { name: /^(Not now|Decline)$/ }).click();
  await expect(card).toHaveCount(0);
}

/** An API call as the signed-in person. */
export async function post(page: Page, path: string, body: object = {}, method = 'POST') {
  return page.evaluate(
    async ([p, b, m]) => {
      const { me } = (await (await fetch('/api/auth/me')).json()) as { me: { csrfToken: string } };
      const res = await fetch(`/api${p}`, {
        method: m,
        headers: { 'Content-Type': 'application/json', 'x-csrf-token': me.csrfToken },
        body: JSON.stringify(b),
      });
      return { status: res.status, body: (await res.json()) as Record<string, never> };
    },
    [path, body, method] as const,
  );
}

/** True when a video on the page is really moving, not just present. */
export async function videoPlays(page: Page) {
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const v = [...document.querySelectorAll('video')].find((x) => x.videoWidth > 0 && !x.paused);
          if (!v) return false;
          const before = v.currentTime;
          await new Promise((r) => setTimeout(r, 400));
          return v.currentTime > before;
        }),
      { timeout: 15_000 },
    )
    .toBe(true);
}
