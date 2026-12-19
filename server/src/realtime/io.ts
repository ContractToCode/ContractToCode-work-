import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import { isFounderLevel, isRoleId, sectionOf } from '@hub/shared/roles.ts';
import { resolveSession, type CookieConfig } from '../auth/sessions.ts';
import { createPresence, type Presence } from './presence.ts';

export type AccessChange = { userId: string; sessionId?: undefined } | { sessionId: string; userId?: undefined };

export interface Realtime {
  /**
   * Account deactivated / password reset: tell the browser and drop every socket now.
   * `exceptSessionId`: the browser that changed its own password — dropped quietly (it reconnects with its new session).
   */
  revokeUser(userId: string, exceptSessionId?: string): void;
  /** Role changed: browser refetches and sockets reconnect into the right rooms. */
  refreshUser(userId: string): void;
  /** One session signed out. */
  endSession(sessionId: string): void;
  /** Only without live connections (Vercel): where `isOnline` gets its answer from. */
  presence?: Presence;
  /** Is the person connected right now (any tab or device)? */
  isOnline(userId: string): boolean;
  /**
   * Tell rooms that something changed. Payloads carry ids and dates only, never content:
   * browsers refetch through the permission-checked API.
   */
  notify(rooms: string[], event: ServerEvent, payload: Record<string, string>): void;
  /** Called whenever someone's access may have ended (the three calls above): calls use it to disconnect people. */
  onAccessChange(listener: (who: AccessChange) => Promise<void>): void;
  close(): Promise<void>;
  /** The underlying server, for emitting to rooms from feature modules (and tests). */
  readonly io: Server | null;
}

function readCookie(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return undefined;
}

export type ServerEvent =
  | 'update:changed'
  | 'update:reply'
  | 'notification:new'
  | 'presence'
  | 'lead:changed'
  | 'task:changed'
  | 'event:changed'
  | 'message:new'
  | 'channel:read'
  | 'call:changed';

const MAX_TIMER_MS = 2 ** 31 - 1; // setTimeout limit (~24.8 days)

/** Rooms a user is allowed to be in. Every join goes through here — clients cannot pick rooms. */
export function roomsFor(userId: string, role: string, sessionId: string): string[] {
  if (!isRoleId(role)) return [];
  const rooms = [`user:${userId}`, `session:${sessionId}`, `section:${sectionOf(role)}`, 'everyone'];
  if (isFounderLevel(role)) rooms.push('founders');
  return rooms;
}

export function createRealtime(httpServer: HttpServer, appOrigin: string, cookie: CookieConfig): Realtime {
  const io = new Server(httpServer, {
    path: '/socket.io',
    cors: { origin: appOrigin, credentials: true },
    serveClient: false,
    transports: ['websocket'], // the only one our client uses
    maxHttpBufferSize: 64 * 1024,
  });

  io.use(async (socket, next) => {
    try {
      const origin = socket.handshake.headers.origin;
      if (origin && origin !== appOrigin) return next(new Error('BAD_ORIGIN'));
      const found = await resolveSession(readCookie(socket.handshake.headers.cookie, cookie.name));
      if (!found || found.user.mustChangePassword) return next(new Error('SIGNED_OUT'));
      socket.data.userId = found.user.id as string;
      socket.data.role = found.user.role;
      socket.data.sessionId = found.session.id as string;
      socket.data.expiresAt = Math.min(
        found.session.expiresAt.getTime(),
        found.session.absoluteExpiresAt.getTime(),
      );
      next();
    } catch {
      next(new Error('SERVER'));
    }
  });

  const online = new Map<string, number>();
  io.on('connection', (socket) => {
    const userId = socket.data.userId as string;
    void socket.join(roomsFor(userId, socket.data.role, socket.data.sessionId));
    // Founders see everyone's online state; section-mates see each other's (the section page shows it).
    const presenceRooms = ['founders', `section:${sectionOf(socket.data.role)}`];
    online.set(userId, (online.get(userId) ?? 0) + 1);
    if (online.get(userId) === 1) io.to(presenceRooms).emit('presence', { userId });
    socket.on('disconnect', () => {
      const left = (online.get(userId) ?? 1) - 1;
      if (left > 0) return void online.set(userId, left);
      online.delete(userId);
      io.to(presenceRooms).emit('presence', { userId });
    });
    // A socket never outlives its session: drop it at expiry; the client reconnects and the handshake re-checks.
    const ms = Math.min(Math.max((socket.data.expiresAt as number) - Date.now(), 0), MAX_TIMER_MS);
    const timer = setTimeout(() => socket.disconnect(true), ms);
    socket.on('disconnect', () => clearTimeout(timer));
  });

  const listeners: ((who: AccessChange) => Promise<void>)[] = [];
  const accessChanged = (who: AccessChange) =>
    listeners.forEach((fn) => void fn(who).catch((err: unknown) => console.error('Access change failed:', (err as Error).message)));

  return {
    onAccessChange: (listener) => void listeners.push(listener),
    revokeUser(userId, exceptSessionId) {
      if (exceptSessionId) {
        io.to(`user:${userId}`).except(`session:${exceptSessionId}`).emit('session:revoked');
      } else {
        io.to(`user:${userId}`).emit('session:revoked');
      }
      io.in(`user:${userId}`).disconnectSockets(true);
      accessChanged({ userId });
    },
    refreshUser(userId) {
      io.to(`user:${userId}`).emit('session:changed');
      io.in(`user:${userId}`).disconnectSockets(true);
      accessChanged({ userId });
    },
    endSession(sessionId) {
      io.in(`session:${sessionId}`).disconnectSockets(true);
      accessChanged({ sessionId });
    },
    isOnline: (userId) => (online.get(userId) ?? 0) > 0,
    notify(rooms, event, payload) {
      if (rooms.length) io.to(rooms).emit(event, payload);
    },
    close: () => new Promise((resolve) => void io.close(() => resolve())),
    io,
  };
}

/** No live connections at all. */
export const noopRealtime: Realtime = {
  revokeUser() {},
  refreshUser() {},
  endSession() {},
  isOnline: () => false,
  notify() {},
  onAccessChange() {},
  close: async () => {},
  io: null,
};

/**
 * For Vercel: browsers ask for news themselves, but losing access must still end calls at once.
 * `keepAlive` lets that finish after the answer has been sent.
 */
export function pollingRealtime(keepAlive: (work: Promise<unknown>) => void): Realtime {
  const presence = createPresence();
  const listeners: ((who: AccessChange) => Promise<void>)[] = [];
  const accessChanged = (who: AccessChange) => {
    presence.forget();
    listeners.forEach((fn) =>
      keepAlive(fn(who).catch((err: unknown) => console.error('Access change failed:', (err as Error).message))),
    );
  };
  return {
    ...noopRealtime,
    presence,
    isOnline: (userId) => presence.has(userId),
    onAccessChange: (listener) => void listeners.push(listener),
    revokeUser: (userId) => accessChanged({ userId }),
    refreshUser: (userId) => accessChanged({ userId }),
    endSession: (sessionId) => accessChanged({ sessionId }),
  };
}
