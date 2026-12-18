import type { QueryClient } from '@tanstack/react-query';

/** Nothing on screen waits for this long, even on a very slow connection. */
const AT_MOST_MS = 4000;

/**
 * Waits until the first screen has its data and the browser has a quiet moment. For things nobody sees straight
 * away (live updates, animation code), so they don't slow down what people are waiting for.
 */
export async function firstScreenDone(qc: QueryClient): Promise<void> {
  const start = performance.now();
  const pause = (ms: number) => new Promise((r) => window.setTimeout(r, ms));
  await pause(0); // the page's own requests start after this one's caller
  while (qc.isFetching() && performance.now() - start < AT_MOST_MS) await pause(50);
  // Safari doesn't have requestIdleCallback.
  const idle = window.requestIdleCallback as typeof window.requestIdleCallback | undefined;
  await new Promise<unknown>((r) => (idle ? idle(r, { timeout: 500 }) : window.setTimeout(r, 100)));
}
