import { useEffect } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { Socket } from 'socket.io-client';
import { meKey } from './auth.ts';
import { firstScreenDone } from './first-screen.ts';
import { getCall } from '../features/calls/store.ts';
import { chatKeysFor } from '../features/chat/api.ts';

let socket: Socket | null = null;

/** On Vercel there are no live connections: ask for news instead, only while the page is in front. */
function poll(qc: QueryClient): () => void {
  const ask = (keys: string[]) => {
    if (document.visibilityState !== 'visible') return;
    for (const k of keys) void qc.invalidateQueries({ queryKey: [k] }); // refetches only what's on screen
  };
  const all = () =>
    ask(['me', 'dashboard', 'grid', 'section', 'notifications', 'my-update', 'leads', 'tasks', 'events', 'chat']);
  const chat = window.setInterval(() => window.location.pathname.startsWith('/chat') && ask(['chat']), 5_000);
  const rest = window.setInterval(all, 30_000);
  // During a call also from a hidden tab: every question makes the server check who may still be in it.
  const calls = window.setInterval(() => {
    if (document.visibilityState === 'visible' || getCall().status !== 'idle') {
      void qc.invalidateQueries({ queryKey: ['calls'] });
    }
  }, 10_000);
  return () => {
    window.clearInterval(calls);
    window.clearInterval(chat);
    window.clearInterval(rest);
  };
}

/**
 * Keeps one live connection while signed in. Loaded after the first screen (dynamic import)
 * so it never delays the first screen. The server decides which rooms we join.
 */
export function useRealtime(userId: string | null): void {
  const qc = useQueryClient();
  useEffect(() => {
    if (!userId) return;
    if (import.meta.env.VITE_LIVE_UPDATES === 'poll') return poll(qc);
    let cancelled = false;
    const start = async () => {
      const { io } = await import('socket.io-client');
      if (cancelled) return;
      const s = io({ path: '/socket.io', transports: ['websocket'], withCredentials: true });
      socket = s;
      // Socket.IO doesn't reconnect by itself after the server drops us (role change, own password change,
      // session expiry) or refuses the handshake. Retry a little later; the server re-checks the session each time.
      let retry: number | undefined;
      let attempts = 0;
      const reconnectSoon = () => {
        window.clearTimeout(retry);
        const wait = Math.min(1000 * 2 ** attempts++, 30_000);
        retry = window.setTimeout(() => !cancelled && !s.connected && s.connect(), wait);
      };
      s.on('disconnect', (reason) => reason === 'io server disconnect' && reconnectSoon());
      // Deactivated or password reset elsewhere: re-check who we are. If the session is gone, the app shows sign-in.
      s.on('session:revoked', () => void qc.invalidateQueries({ queryKey: meKey }));
      // Daily updates: events carry only a date/section; we refetch through the permission-checked API.
      const refresh = (...keys: string[]) => keys.forEach((k) => void qc.invalidateQueries({ queryKey: [k] }));
      s.on('update:changed', () => refresh('dashboard', 'grid', 'section'));
      s.on('update:reply', () => refresh('dashboard', 'my-update'));
      s.on('notification:new', () => refresh('notifications', 'my-update', 'leads', 'tasks'));
      s.on('presence', () => {
        refresh('dashboard', 'section');
        for (const key of chatKeysFor('presence', '')) void qc.invalidateQueries({ queryKey: key });
      });
      s.on('lead:changed', () => refresh('leads'));
      s.on('task:changed', () => refresh('tasks', 'leads', 'events'));
      s.on('event:changed', () => refresh('events'));
      s.on('call:changed', () => refresh('calls'));
      // Chat: the event names the channel only; messages come through the permission-checked API.
      // Bursts are grouped, so a busy channel costs a few requests rather than several per message.
      const due = new Map<string, readonly unknown[]>();
      let flush: number | undefined;
      const chatEvent = (event: 'message' | 'read') => (p: { channelId?: string } | undefined) => {
        for (const key of chatKeysFor(event, p?.channelId ?? '')) due.set(JSON.stringify(key), key);
        flush ??= window.setTimeout(() => {
          flush = undefined;
          const keys = [...due.values()];
          due.clear();
          keys.forEach((queryKey) => void qc.invalidateQueries({ queryKey }));
        }, 250);
      };
      s.on('message:new', chatEvent('message'));
      s.on('channel:read', chatEvent('read'));
      // After a reconnect we may have missed events: refetch what's on screen.
      let connectedBefore = false;
      s.on('connect', () => {
        attempts = 0;
        if (connectedBefore) refresh('dashboard', 'grid', 'section', 'notifications', 'my-update', 'leads', 'tasks', 'events', 'chat', 'calls');
        connectedBefore = true;
      });
      // Role changed: refresh everything we know (the reconnect puts us in the right rooms).
      s.on('session:changed', () => void qc.invalidateQueries());
      s.on('connect_error', async () => {
        await qc.invalidateQueries({ queryKey: meKey });
        if (qc.getQueryData(meKey)) reconnectSoon(); // still signed in: the failure was temporary
      });
    };
    void firstScreenDone(qc).then(() => cancelled || void start());
    return () => {
      cancelled = true;
      socket?.removeAllListeners();
      socket?.close();
      socket = null;
    };
  }, [userId, qc]);
}
