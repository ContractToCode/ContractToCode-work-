/**
 * The three GSAP moments (login entrance lives in AuthLayout). GSAP is loaded on demand, never on first paint,
 * skipped for reduced motion, animates transform/opacity only, and never touches elements motion/react controls.
 */
import { istDate } from '@hub/shared/updates.ts';

type Gsap = typeof import('gsap').gsap;
let loading: Promise<Gsap> | null = null;
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Start fetching GSAP early (e.g. when a page mounts) so the moment is ready when needed. */
export function preloadGsap(): Promise<Gsap> {
  loading ??= import('gsap').then((m) => m.gsap);
  return loading;
}

/** "Update posted": the banner settles in and its check mark pops. ~450 ms. */
export async function playPosted(banner: HTMLElement | null): Promise<void> {
  if (!banner || reduced()) return;
  const gsap = await preloadGsap();
  const icon = banner.querySelector('svg');
  const tl = gsap.timeline();
  tl.from(banner, { opacity: 0, y: 8, duration: 0.25, ease: 'power2.out', clearProps: 'all' });
  if (icon) tl.from(icon, { scale: 0.4, duration: 0.35, ease: 'back.out(2.2)', clearProps: 'transform' }, '-=0.15');
}

const INTRO_KEY = 'hub:dashboard-intro';

/** Not played yet today? Otherwise there's no reason to fetch GSAP at all. */
export function introDue(): boolean {
  try {
    return !reduced() && localStorage.getItem(INTRO_KEY) !== istDate();
  } catch {
    return false;
  }
}

/**
 * First dashboard load of the IST day: rows marked [data-intro] rise in, staggered, under 800 ms.
 * Only plays if GSAP is already loaded when the data arrives — never hides content while waiting.
 */
export function playDashboardIntro(root: HTMLElement | null, gsap: Gsap | null): void {
  if (!root || !gsap || !introDue()) return;
  try {
    localStorage.setItem(INTRO_KEY, istDate());
  } catch {
    return; // can't remember it was played: don't play it on every visit
  }
  const items = root.querySelectorAll<HTMLElement>('[data-intro]');
  gsap.from(items, { opacity: 0, y: 12, duration: 0.35, ease: 'power2.out', stagger: { amount: 0.35 }, clearProps: 'all' });
}
