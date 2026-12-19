import { useSyncExternalStore } from 'react';
import type { ActiveCall, ChannelSummary, Me } from '@hub/shared/types.ts';
import { CALL_RING_SECONDS } from '@hub/shared/calls.ts';
import { play } from '../../lib/sound.ts';
import { setTitleAlert, setUnreadCount } from '../../lib/title.ts';
import { getPrefs } from './prefs.ts';

/**
 * Decides when the Hub rings and which pop-ups show. Lives outside React: the same rules run for a live connection
 * and for polling, because both only look at what changed in the calls and channels we already load.
 */
export interface Toast {
  id: string;
  kind: 'message' | 'missed';
  channel: Pick<ChannelSummary, 'id' | 'kind' | 'section' | 'name'>;
  author: { name: string; section: NonNullable<ChannelSummary['section']> };
  text: string;
  unread: number;
}
interface AlertState {
  ringing: ActiveCall | null;
  silenced: boolean;
  toasts: Toast[];
}
const NOTHING: AlertState = { ringing: null, silenced: false, toasts: [] };
const MAX_TOASTS = 3;

let state = NOTHING;
const listeners = new Set<() => void>();
function set(patch: Partial<AlertState>) {
  state = { ...state, ...patch };
  listeners.forEach((fn) => fn());
}
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};
export const useAlerts = <T>(pick: (s: AlertState) => T): T =>
  useSyncExternalStore(subscribe, () => pick(state));

/** One call, from its start to its end. A new call in the same chat is a new one. */
const keyOf = (c: ActiveCall) => `${c.channelId}@${c.startedAt}`;
/** Answered, declined or rung long enough: never rings again. */
const handled = new Set<string>();
const firstSeen = new Map<string, number>();
/** Direct calls that rang here and weren't answered: if they end, that's a missed call. */
const rang = new Map<string, ActiveCall>();
/** The last message we knew of, per channel. Null until the first list: what was there before isn't news. */
let known: Map<string, string> | null = null;
let go: (path: string) => void = () => {};
let stopSound = () => {};
let ringTimer: number | undefined;
let systemNote: Notification | null = null;
let lastDing = 0;

const hidden = () => document.visibilityState !== 'visible';
/** Other Hub tabs in this browser stop ringing together with this one. */
const tabs = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('hub-alerts');
tabs?.addEventListener('message', (e: MessageEvent<{ handled?: string }>) => {
  if (e.data.handled) finish(e.data.handled);
});

/** The computer's own notification, for when the Hub is behind other windows. Only if the person turned it on. */
function systemNotification(
  title: string,
  body: string,
  tag: string,
  path: string,
  stay: boolean,
): Notification | null {
  if (!hidden() || typeof Notification === 'undefined' || Notification.permission !== 'granted') return null;
  try {
    const n = new Notification(title, {
      body,
      tag,
      icon: '/favicon.svg',
      requireInteraction: stay,
      silent: true,
    });
    n.onclick = () => {
      window.focus();
      go(path);
      n.close();
    };
    return n;
  } catch {
    return null; // Android allows this only from a service worker
  }
}

function ding(id: string, quiet: boolean) {
  if (!getPrefs().message || Date.now() - lastDing < 1500) return; // several at once sound once
  lastDing = Date.now();
  play('message', id, { volume: quiet ? 0.35 : 0.9 });
}

export const callerOf = (c: ActiveCall) => c.people[0]!;

function hush() {
  stopSound();
  stopSound = () => {};
  window.clearTimeout(ringTimer);
  setTitleAlert(null);
  systemNote?.close();
  systemNote = null;
}

function finish(key: string) {
  handled.add(key);
  rang.delete(key);
  if (state.ringing && keyOf(state.ringing) === key) {
    hush();
    set({ ringing: null, silenced: false });
  }
}

/** You answered or declined: quiet, in every tab. */
export function handledCall(c: ActiveCall): void {
  finish(keyOf(c));
  tabs?.postMessage({ handled: keyOf(c) });
}

export function silence(): void {
  stopSound();
  set({ silenced: true });
}

function ring(next: ActiveCall, busy: boolean) {
  const key = keyOf(next);
  hush();
  if (!firstSeen.has(key)) firstSeen.set(key, Date.now());
  if (next.kind === 'dm') rang.set(key, next);
  const left = firstSeen.get(key)! + CALL_RING_SECONDS * 1000 - Date.now();
  ringTimer = window.setTimeout(
    () => {
      handled.add(key); // stays in `rang`: if it ends unanswered, you're told you missed it
      hush();
      set({ ringing: null, silenced: false });
    },
    Math.max(left, 0),
  );
  // In another call already: one short sound instead of a ringtone over the conversation.
  if (busy) ding(key, true);
  else if (getPrefs().ringtone) stopSound = play('ringtone', key, { loop: true, volume: 0.9 });
  const who = callerOf(next).name;
  setTitleAlert(`Incoming call · ${who}`);
  systemNote = systemNotification(
    `${who} is calling`,
    next.kind === 'dm' ? 'Direct call' : `In #${next.name}`,
    key,
    `/call/${next.channelId}`,
    true,
  );
  set({ ringing: next, silenced: false });
}

const rank = (c: ActiveCall, me: Me) => (c.kind === 'dm' ? 0 : c.section === me.section ? 1 : 2);

/** Every time the list of live calls changes (or you move to another page). */
export function onCalls(list: ActiveCall[], me: Me, busy: boolean): void {
  for (const [key, c] of rang) {
    const now = list.find((x) => keyOf(x) === key);
    if (now && !now.declined.includes(me.id) && !now.people.some((p) => p.id === me.id)) continue;
    rang.delete(key);
    if (now) continue; // answered or declined on another device
    handled.add(key);
    const who = callerOf(c);
    const channel = { id: c.channelId, kind: c.kind, section: c.section, name: c.name };
    addToast({ id: key, kind: 'missed', channel, author: who, text: 'Missed call', unread: 0 });
    ding(`missed-${key}`, busy);
    systemNotification(
      `Missed call from ${who.name}`,
      'Open the Hub to call back',
      key,
      `/chat/${c.channelId}`,
      false,
    );
  }
  const next = list
    .filter((c) => c.ringing && c.people.length && !handled.has(keyOf(c)))
    .filter((c) => window.location.pathname !== `/call/${c.channelId}`) // its own page already offers Join
    .sort((a, b) => rank(a, me) - rank(b, me))[0];
  const current = state.ringing;
  if (current && next && keyOf(current) === keyOf(next)) {
    if (current.people.length !== next.people.length) set({ ringing: next });
  } else if (next) {
    ring(next, busy);
  } else if (current) {
    hush();
    set({ ringing: null, silenced: false });
  }
}

function addToast(t: Toast) {
  const others = state.toasts.filter((x) => x.channel.id !== t.channel.id || x.kind !== t.kind);
  set({ toasts: [t, ...others].slice(0, MAX_TOASTS) });
}
export const closeToast = (id: string) => set({ toasts: state.toasts.filter((t) => t.id !== id) });

/** Opening a chat takes its pop-ups away. */
export function onPage(pathname: string): void {
  const toasts = state.toasts.filter(
    (t) => pathname !== `/chat/${t.channel.id}` && pathname !== `/call/${t.channel.id}`,
  );
  if (toasts.length !== state.toasts.length) set({ toasts });
}

/** Every time the list of channels changes. */
export function onChannels(channels: ChannelSummary[], me: Me, busy: boolean): void {
  setUnreadCount(channels.reduce((n, c) => n + c.unread, 0));
  const before = known;
  known = new Map(channels.map((c) => [c.id, c.last?.id ?? '']));
  if (!before) return;
  for (const c of channels) {
    const last = c.last;
    if (!last || before.get(c.id) === last.id || !c.unread || last.by?.id === me.id) continue;
    const open = window.location.pathname === `/chat/${c.id}`;
    if (open && !hidden()) continue; // you're looking at it
    const author = last.by ?? { name: last.author, section: c.section ?? 'founders' };
    ding(last.id, busy);
    systemNotification(
      c.kind === 'dm' ? author.name : `${author.name} in #${c.name}`,
      last.text,
      `chat-${c.id}`,
      `/chat/${c.id}`,
      false,
    );
    if (!open) {
      const channel = { id: c.id, kind: c.kind, section: c.section, name: c.name };
      addToast({ id: last.id, kind: 'message', channel, author, text: last.text, unread: c.unread });
    }
  }
}

export function startAlerts(navigate: (path: string) => void): void {
  go = navigate;
}
/** Signed out, or someone else signed in: nothing of the last person stays. */
export function resetAlerts(): void {
  hush();
  handled.clear();
  firstSeen.clear();
  rang.clear();
  known = null;
  setUnreadCount(0);
  set(NOTHING);
}
