import { useEffect, useState, useSyncExternalStore } from 'react';
import { setPageName } from './title.ts';

/** The browser tab, the history list and screen readers say which page this is. */
export function usePageTitle(title: string): void {
  useEffect(() => {
    setPageName(title);
  }, [title]);
}

function subscribeOnline(cb: () => void) {
  window.addEventListener('online', cb);
  window.addEventListener('offline', cb);
  return () => {
    window.removeEventListener('online', cb);
    window.removeEventListener('offline', cb);
  };
}
export function useOnline(): boolean {
  return useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );
}

const reducedQuery = '(prefers-reduced-motion: reduce)';
function subscribeReduced(cb: () => void) {
  const mq = window.matchMedia(reducedQuery);
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
}
export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReduced,
    () => window.matchMedia(reducedQuery).matches,
    () => false,
  );
}

export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setMatches(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return matches;
}

/** Desktop layout (top bar) from 1024px, mobile layout (bottom bar) below — same as the screens. */
export const useIsDesktop = () => useMediaQuery('(min-width: 1024px)');

/** Forms next to the brand panel start in the first field. On a phone that would hide the top and open the keyboard. */
export const startInField = (): boolean => window.matchMedia('(min-width: 1024px)').matches;
