import { useSyncExternalStore } from 'react';

/** Sound choices, kept in this browser (a phone and an office computer can differ). */
export interface AlertPrefs {
  ringtone: boolean;
  message: boolean;
  /** "Not now" on the offer to turn on background alerts. */
  asked: boolean;
}
const KEY = 'hub:alerts';
const DEFAULTS: AlertPrefs = { ringtone: true, message: true, asked: false };

function read(): AlertPrefs {
  try {
    return { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<AlertPrefs>) };
  } catch {
    return DEFAULTS;
  }
}
let prefs = read();
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((fn) => fn());
window.addEventListener('storage', (e) => {
  if (e.key !== KEY) return;
  prefs = read();
  tell();
});

export const getPrefs = () => prefs;
export function setPrefs(patch: Partial<AlertPrefs>): void {
  prefs = { ...prefs, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    // Private window: it lasts until the tab closes.
  }
  tell();
}
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};
export const usePrefs = () => useSyncExternalStore(subscribe, getPrefs);
