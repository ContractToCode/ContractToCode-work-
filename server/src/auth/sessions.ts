import type { Request, Response } from 'express';
import { Session, User, type SessionDoc, type UserDoc } from '../db/models.ts';
import { randomToken, sha256 } from './crypto.ts';

const IDLE_MS = 7 * 24 * 60 * 60 * 1000; // signed out after 7 days without use
const ABSOLUTE_MS = 30 * 24 * 60 * 60 * 1000; // and always after 30 days
const TOUCH_EVERY_MS = 60 * 60 * 1000; // write lastUsedAt at most once an hour

export interface CookieConfig {
  name: string;
  secure: boolean;
}

export function cookieConfig(production: boolean): CookieConfig {
  // __Host- prefix: browser only accepts it over HTTPS, path=/, no Domain — cannot be set by subdomains.
  return production ? { name: '__Host-hub_sid', secure: true } : { name: 'hub_sid', secure: false };
}

export async function createSession(
  res: Response,
  req: Request,
  user: UserDoc,
  cookie: CookieConfig,
): Promise<SessionDoc> {
  const token = randomToken();
  const now = Date.now();
  const session = await Session.create({
    tokenHash: sha256(token),
    userId: user._id,
    sessionVersion: user.sessionVersion,
    csrfToken: randomToken(24),
    expiresAt: new Date(now + IDLE_MS),
    absoluteExpiresAt: new Date(now + ABSOLUTE_MS),
    lastUsedAt: new Date(now),
    ip: req.ip ?? '',
    userAgent: String(req.get('user-agent') ?? '').slice(0, 300),
  });
  res.cookie(cookie.name, token, {
    httpOnly: true,
    secure: cookie.secure,
    sameSite: 'lax',
    path: '/',
    maxAge: ABSOLUTE_MS,
  });
  return session;
}

export function clearSessionCookie(res: Response, cookie: CookieConfig): void {
  res.clearCookie(cookie.name, { httpOnly: true, secure: cookie.secure, sameSite: 'lax', path: '/' });
}

/** Resolve a raw cookie token to a live session + active user, or null. Used by HTTP and Socket.IO. */
export async function resolveSession(token: unknown): Promise<{ session: SessionDoc; user: UserDoc } | null> {
  // cookie-parser turns "j:{...}" values into objects — only accept a plain short string.
  if (typeof token !== 'string' || !token || token.length > 100) return null;
  const session = await Session.findOne({ tokenHash: sha256(token) });
  if (!session) return null;
  const now = Date.now();
  if (session.expiresAt.getTime() <= now || session.absoluteExpiresAt.getTime() <= now) {
    await session.deleteOne();
    return null;
  }
  const user = await User.findById(session.userId);
  if (!user || user.status !== 'active' || user.sessionVersion !== session.sessionVersion) {
    await session.deleteOne();
    return null;
  }
  if (now - session.lastUsedAt.getTime() > TOUCH_EVERY_MS) {
    session.lastUsedAt = new Date(now);
    session.expiresAt = new Date(Math.min(now + IDLE_MS, session.absoluteExpiresAt.getTime()));
    user.lastSeenAt = new Date(now);
    await Promise.all([session.save(), user.save()]);
  }
  return { session, user };
}

/** End every session of a user (deactivate, password reset, role change). */
export async function revokeAllSessions(user: UserDoc): Promise<void> {
  user.sessionVersion += 1;
  await user.save();
  await Session.deleteMany({ userId: user._id });
}
