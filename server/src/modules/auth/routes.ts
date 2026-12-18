import { Router, type Request } from 'express';
import { rateLimit } from 'express-rate-limit';
import {
  changePasswordSchema,
  firstLoginSchema,
  loginSchema,
  setupSchema,
  PASSWORD_MIN,
} from '@hub/shared/schemas.ts';
import { z } from 'zod';
import { HttpError, parse } from '../../http/errors.ts';
import { Session, Settings, User, audit, type SessionDoc, type UserDoc } from '../../db/models.ts';
import { burnPasswordCheck, hashPassword, safeEqual, verifyPassword } from '../../auth/crypto.ts';
import {
  clearSessionCookie,
  createSession,
  revokeAllSessions,
  type CookieConfig,
} from '../../auth/sessions.ts';
import { requireAuth, requireSessionOnly } from '../../auth/middleware.ts';
import type { Realtime } from '../../realtime/io.ts';
import { toMe } from '../people/serialize.ts';

const MAX_FAILED = 5;
const LOCK_MS = 15 * 60 * 1000;

// One reply for unknown email, wrong password and a paused (locked) account, so nobody can probe which emails exist.
const wrongCredentials = () =>
  new HttpError(
    401,
    'BAD_CREDENTIALS',
    'That email and password don’t match. After 5 wrong tries, sign-in pauses for 15 minutes.',
  );

export interface AuthDeps {
  cookie: CookieConfig;
  realtime: Realtime;
  setupToken: string | undefined;
  /** Disable IP rate limits in automated tests. */
  rateLimit: boolean;
}

/** Check email + password with lockout. Returns the user or throws. */
async function checkCredentials(email: string, password: string): Promise<UserDoc> {
  const user = await User.findOne({ email });
  if (!user || user.status !== 'active') {
    await burnPasswordCheck(password);
    throw wrongCredentials();
  }
  if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
    await burnPasswordCheck(password); // same timing as a real check
    throw wrongCredentials();
  }
  if (!(await verifyPassword(user.passwordHash, password))) {
    // Atomic increment: parallel guesses can't all read the same count.
    const after = await User.findOneAndUpdate(
      { _id: user._id },
      { $inc: { failedLogins: 1 } },
      { returnDocument: 'after' },
    );
    if (after && after.failedLogins >= MAX_FAILED) {
      await User.updateOne(
        { _id: user._id },
        { $set: { failedLogins: 0, lockedUntil: new Date(Date.now() + LOCK_MS) } },
      );
      await audit(user._id, 'auth.locked', user._id);
    } else {
      await audit(null, 'auth.failed', user._id);
    }
    throw wrongCredentials();
  }
  if (
    user.mustChangePassword &&
    (!user.tempPasswordExpiresAt || user.tempPasswordExpiresAt.getTime() <= Date.now())
  ) {
    throw new HttpError(
      410,
      'TEMP_EXPIRED',
      'This temporary password has expired. Ask a founder to reset it and send you a new one.',
    );
  }
  user.failedLogins = 0;
  user.lockedUntil = null;
  user.lastSeenAt = new Date();
  await user.save();
  return user;
}

export function authRoutes(deps: AuthDeps): Router {
  const r = Router();
  const strictLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: deps.rateLimit ? 20 : 10_000,
    // Only failed attempts count, so a whole office behind one IP can sign in on a busy morning.
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, _res, next) =>
      next(
        new HttpError(
          429,
          'RATE_LIMIT',
          'Too many attempts from this network. Wait a few minutes and try again.',
        ),
      ),
  });

  r.get('/setup-status', async (_req, res) => {
    const settings = await Settings.findById('app');
    const needsSetup = !settings?.setupCompletedAt && (await User.estimatedDocumentCount()) === 0;
    res.json({ needsSetup, setupEnabled: needsSetup && Boolean(deps.setupToken) });
  });

  // One-time creation of the first Founder. Locked forever once it succeeds.
  r.post('/setup', strictLimit, async (req, res) => {
    const input = parse(setupSchema, req.body);
    if (!deps.setupToken) throw new HttpError(403, 'SETUP_DISABLED', 'Setup is not enabled on this server.');
    if (!safeEqual(input.setupToken, deps.setupToken)) {
      throw new HttpError(403, 'BAD_SETUP_TOKEN', 'That setup code is not right.', {
        setupToken: 'That setup code is not right.',
      });
    }
    // Atomic claim: only one request can flip setupCompletedAt from null.
    const claimed = await Settings.findOneAndUpdate(
      { _id: 'app', setupCompletedAt: null },
      { $set: { setupCompletedAt: new Date() } },
      { upsert: true, returnDocument: 'after' },
    ).catch(() => null);
    if (!claimed || (await User.estimatedDocumentCount()) > 0) {
      throw new HttpError(409, 'SETUP_DONE', 'Team Hub is already set up. Sign in instead.');
    }
    let user: UserDoc;
    try {
      user = await User.create({
        name: input.name,
        email: input.email,
        passwordHash: await hashPassword(input.password),
        role: 'founder',
      });
    } catch (err) {
      // Release the claim so setup can be retried.
      await Settings.updateOne({ _id: 'app' }, { $set: { setupCompletedAt: null } });
      throw err;
    }
    await audit(user._id, 'setup.founder_created', user._id);
    const session = await createSession(res, req, user, deps.cookie);
    res.status(201).json({ me: toMe(user, session) });
  });

  r.post('/login', strictLimit, async (req, res) => {
    const input = parse(loginSchema, req.body);
    const user = await checkCredentials(input.email, input.password);
    if (req.auth) {
      // Someone else (or the same person) was signed in on this browser: end that session.
      await Session.deleteOne({ _id: req.auth.session._id });
      deps.realtime.endSession(req.auth.session.id as string);
    }
    const session = await createSession(res, req, user, deps.cookie);
    await audit(user._id, 'auth.login', user._id);
    res.json({ me: toMe(user, session) });
  });

  // "First-time setup" tab: email + temporary password + new password in one step.
  r.post('/first-login', strictLimit, async (req, res) => {
    const input = parse(firstLoginSchema, req.body);
    const user = await checkCredentials(input.email, input.tempPassword);
    if (!user.mustChangePassword) {
      throw new HttpError(409, 'ALREADY_SET', 'Your password is already set. Use Sign in.');
    }
    // Ends any session someone opened with the temporary password, then signs this browser in.
    const session = await rotatePassword(req, res, user, input.password, deps);
    await audit(user._id, 'auth.first_login', user._id);
    res.json({ me: toMe(user, session) });
  });

  r.get('/me', (req, res) => {
    if (!req.auth) throw new HttpError(401, 'SIGNED_OUT', 'Please sign in.');
    res.json({ me: toMe(req.auth.user, req.auth.session) });
  });

  r.post('/logout', requireSessionOnly, async (req: Request, res) => {
    const auth = req.auth!;
    await Session.deleteOne({ _id: auth.session._id });
    deps.realtime.endSession(auth.session.id as string);
    await audit(auth.user._id, 'auth.logout', auth.user._id);
    clearSessionCookie(res, deps.cookie);
    res.json({ ok: true });
  });

  // After signing in with a temporary password: choose a new one (no need to type the temporary one again).
  r.post('/set-password', strictLimit, requireSessionOnly, async (req, res) => {
    const auth = req.auth!;
    if (!auth.user.mustChangePassword) {
      throw new HttpError(
        409,
        'ALREADY_SET',
        'Your password is already set. Change it from your account page.',
      );
    }
    if (!auth.user.tempPasswordExpiresAt || auth.user.tempPasswordExpiresAt.getTime() <= Date.now()) {
      throw new HttpError(
        410,
        'TEMP_EXPIRED',
        'This temporary password has expired. Ask a founder to reset it and send you a new one.',
      );
    }
    const input = parse(
      z
        .object({
          password: z.string().min(PASSWORD_MIN, `Use at least ${PASSWORD_MIN} characters.`).max(200),
          confirm: z.string(),
        })
        .refine((v) => v.password === v.confirm, {
          path: ['confirm'],
          message: 'The passwords don’t match.',
        }),
      req.body,
    );
    if (await verifyPassword(auth.user.passwordHash, input.password)) {
      throw new HttpError(400, 'VALIDATION', 'Choose a password that is different from the temporary one.', {
        password: 'Choose a password that is different from the temporary one.',
      });
    }
    const session = await rotatePassword(
      req,
      res,
      auth.user,
      input.password,
      deps,
      auth.session.id as string,
    );
    await audit(auth.user._id, 'auth.temp_password_replaced', auth.user._id);
    res.json({ me: toMe(auth.user, session) });
  });

  r.post('/change-password', strictLimit, requireAuth, async (req, res) => {
    const auth = req.auth!;
    const input = parse(changePasswordSchema, req.body);
    if (!(await verifyPassword(auth.user.passwordHash, input.currentPassword))) {
      throw new HttpError(400, 'VALIDATION', 'Your current password is not right.', {
        currentPassword: 'Your current password is not right.',
      });
    }
    const session = await rotatePassword(
      req,
      res,
      auth.user,
      input.password,
      deps,
      auth.session.id as string,
    );
    await audit(auth.user._id, 'auth.password_changed', auth.user._id);
    res.json({ me: toMe(auth.user, session) });
  });

  return r;
}

async function setNewPassword(user: UserDoc, password: string): Promise<void> {
  user.passwordHash = await hashPassword(password);
  user.mustChangePassword = false;
  user.tempPasswordExpiresAt = null;
}

/**
 * New password ends every session (other devices are told and dropped; this browser's own socket is dropped
 * quietly and reconnects), then signs this browser in fresh. Caller sends the response.
 */
async function rotatePassword(
  req: Request,
  res: import('express').Response,
  user: UserDoc,
  password: string,
  deps: AuthDeps,
  currentSessionId?: string,
): Promise<SessionDoc> {
  await setNewPassword(user, password);
  await revokeAllSessions(user); // saves user
  deps.realtime.revokeUser(user.id as string, currentSessionId);
  return createSession(res, req, user, deps.cookie);
}
