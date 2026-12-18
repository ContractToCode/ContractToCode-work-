import { useSyncExternalStore } from 'react';
import type { Track } from 'livekit-client';
import type { SectionId } from '@hub/shared/roles.ts';
import type { ChannelKind } from '@hub/shared/chat.ts';

/**
 * The call you're in. It lives outside React so it keeps running while you move between pages.
 * This file is small and always loaded; LiveKit itself (engine.ts) is fetched when you first join.
 */
export interface CallChannel {
  id: string;
  kind: ChannelKind;
  section: SectionId | null;
  /** "developers", or the other person's name in a direct call. */
  name: string;
}

export interface CallPerson {
  id: string;
  name: string;
  section: SectionId;
  isMe: boolean;
  speaking: boolean;
  mic: boolean;
  weak: boolean;
  camera: Track | null;
  screen: Track | null;
}

export interface CallState {
  status: 'idle' | 'joining' | 'live' | 'reconnecting';
  channel: CallChannel | null;
  startedAt: number;
  people: CallPerson[];
  /** Who spoke last (for the small window). */
  speakerId: string | null;
  mic: boolean;
  camera: boolean;
  sharing: boolean;
  /** A switch that's being flipped right now. */
  busy: 'mic' | 'camera' | 'screen' | null;
  /** The browser is waiting for a click before it plays sound. */
  soundBlocked: boolean;
  /** Something the person should know: no microphone, removed from the call… */
  notice: string | null;
  /** The separate always-on-top window, when open. */
  popup: Window | null;
}

const IDLE: CallState = {
  status: 'idle',
  channel: null,
  startedAt: 0,
  people: [],
  speakerId: null,
  mic: false,
  camera: false,
  sharing: false,
  busy: null,
  soundBlocked: false,
  notice: null,
  popup: null,
};

let state = IDLE;
const listeners = new Set<() => void>();
export const getCall = () => state;
export function setCall(patch: Partial<CallState>): void {
  state = { ...state, ...patch };
  listeners.forEach((fn) => fn());
}
/** Back to "not in a call", optionally saying why. */
export function endCall(notice: string | null = null): void {
  const { popup } = state;
  setCall({ ...IDLE, notice });
  popup?.close();
}

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};
/** `pick` must return a value from the state itself (not a new object each time). */
export function useCall<T>(pick: (s: CallState) => T): T {
  return useSyncExternalStore(subscribe, () => pick(state));
}

type Engine = typeof import('./engine.ts');
let engine: Engine | null = null;
const load = async () => {
  try {
    return (engine ??= await import('./engine.ts'));
  } catch {
    // Offline, or the Hub was updated while this tab was open.
    throw new Error('The call couldn’t be loaded. Check your connection, reload the page and try again.');
  }
};

/** Joins (or starts) a channel's call. Leaves the one you're in first. */
export async function joinCall(channel: CallChannel): Promise<void> {
  if (state.channel?.id === channel.id && state.status !== 'idle') return;
  endCall();
  setCall({ status: 'joining', channel });
  try {
    const e = await load();
    await e.disconnect();
    if (state.channel !== channel) return; // left, or chose another call, meanwhile
    await e.connect(channel);
  } catch (err) {
    if (state.channel === channel) {
      endCall(err instanceof Error ? err.message : 'The call didn’t connect. Try again.');
    }
  }
}

export function leaveCall(): void {
  if (state.status === 'idle') return;
  endCall();
  void engine?.disconnect();
}

export const toggleMic = () => void engine?.toggle('mic');
export const toggleCamera = () => void engine?.toggle('camera');
export const toggleScreen = () => void engine?.toggle('screen');
export const turnOnSound = () => void engine?.startSound();
export const dismissNotice = () => setCall({ notice: null });
