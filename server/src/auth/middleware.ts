import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { canManagePeople, isRoleId, type Actor } from '@hub/shared/roles.ts';
import { HttpError, forbidden } from '../http/errors.ts';
import type { SessionDoc, UserDoc } from '../db/models.ts';
import { resolveSession, type CookieConfig } from './sessions.ts';
import { safeEqual } from './crypto.ts';

export interface AuthContext {
  session: SessionDoc;
  user: UserDoc;
  actor: Actor;
}

declare module 'express-serve-static-core' {
  interface Request {
    auth?: AuthContext;
  }
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Cross-site request guard for every state-changing request:
 * the browser must say the request came from our own origin.
 */
export function sameOrigin(appOrigin: string): RequestHandler {
  return (req, _res, next) => {
    if (SAFE_METHODS.has(req.method)) return next();
    const origin = req.get('origin');
    const site = req.get('sec-fetch-site');
    if (origin ? origin === appOrigin : site === 'same-origin') return next();
    next(new HttpError(403, 'BAD_ORIGIN', 'This request came from somewhere we don’t trust.'));
  };
}

/** Loads the session if there is one; never fails. */
export function loadSession(cookie: CookieConfig): RequestHandler {
  return async (req, _res, next) => {
    try {
      const token: unknown = req.cookies?.[cookie.name];
      const found = await resolveSession(token);
      if (found && isRoleId(found.user.role)) {
        req.auth = { ...found, actor: { id: found.user.id as string, role: found.user.role } };
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}

function requireSession(req: Request): AuthContext {
  if (!req.auth) throw new HttpError(401, 'SIGNED_OUT', 'Please sign in again.');
  return req.auth;
}

function checkCsrf(req: Request, auth: AuthContext): void {
  if (SAFE_METHODS.has(req.method)) return;
  const sent = req.get('x-csrf-token') ?? '';
  if (!safeEqual(sent, auth.session.csrfToken)) {
    throw new HttpError(403, 'CSRF', 'Your session needs refreshing. Reload the page and try again.');
  }
}

/** Signed in, CSRF-checked, and has replaced any temporary password. */
export const requireAuth: RequestHandler = (req: Request, _res: Response, next: NextFunction) => {
  try {
    const auth = requireSession(req);
    checkCsrf(req, auth);
    if (auth.user.mustChangePassword) {
      throw new HttpError(403, 'MUST_CHANGE_PASSWORD', 'Set a new password before continuing.');
    }
    next();
  } catch (err) {
    next(err);
  }
};

/** Signed in and CSRF-checked, but may still be on a temporary password (set-password, logout, me). */
export const requireSessionOnly: RequestHandler = (req, _res, next) => {
  try {
    checkCsrf(req, requireSession(req));
    next();
  } catch (err) {
    next(err);
  }
};

export const requirePeopleManager: RequestHandler = (req, _res, next) => {
  if (!req.auth || !canManagePeople(req.auth.actor)) return next(forbidden());
  next();
};
