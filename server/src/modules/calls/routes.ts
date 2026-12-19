import express, { Router, type RequestHandler } from 'express';
import { canJoinCall, canSeeDashboard } from '@hub/shared/roles.ts';
import { objectIdSchema } from '@hub/shared/schemas.ts';
import { HttpError, forbidden, notFound, parse } from '../../http/errors.ts';
import { Channel, User } from '../../db/models.ts';
import { requireAuth } from '../../auth/middleware.ts';
import type { Calls } from '../../calls/service.ts';
import { chanActor } from '../chat/channels.ts';

const JOINS_PER_MINUTE = 20;

export function callRoutes(calls: Calls): Router {
  const r = Router();
  r.use(requireAuth);

  const recent = new Map<string, number[]>();
  function checkRate(userId: string) {
    const now = Date.now();
    const mine = (recent.get(userId) ?? []).filter((x) => now - x < 60_000);
    if (mine.length >= JOINS_PER_MINUTE) throw new HttpError(429, 'RATE_LIMITED', 'Wait a moment, then try joining again.');
    recent.set(userId, [...mine, now]);
  }

  /** Calls going on now that you may join. */
  r.get('/', async (req, res) => {
    res.json({ enabled: calls.enabled, calls: await calls.active(req.auth!.actor) });
  });

  /** Minutes used this month (founders). */
  r.get('/usage', async (req, res) => {
    if (!canSeeDashboard(req.auth!.actor)) throw forbidden();
    res.json({ enabled: calls.enabled, usage: await calls.usage() });
  });

  /** "Not now": stops the ringing. Same rule as joining. */
  r.post('/:channelId/decline', async (req, res) => {
    const c = await Channel.findById(parse(objectIdSchema, req.params.channelId));
    if (!c || !canJoinCall(req.auth!.actor, chanActor(c))) throw notFound('That channel');
    await calls.decline(c, req.auth!.actor.id);
    res.json({ ok: true });
  });

  /** A short-lived pass for one channel's call. This check is the only way in. */
  r.post('/:channelId/token', async (req, res) => {
    const { actor, user, session } = req.auth!;
    const c = await Channel.findById(parse(objectIdSchema, req.params.channelId));
    // Same answer for "doesn't exist" and "not yours".
    if (!c || !canJoinCall(actor, chanActor(c))) throw notFound('That channel');
    if (c.kind === 'dm') {
      const other = await User.findById(c.memberIds.map(String).find((id) => id !== actor.id));
      if (!other || other.status !== 'active') {
        throw new HttpError(409, 'INACTIVE', 'This person’s account is deactivated, so you can’t call them.');
      }
    }
    checkRate(actor.id);
    res.json(await calls.join(c, user, session.id as string));
  });

  return r;
}

/** LiveKit tells us who joined and left. No cookie or CSRF here: the signature is the check. */
export function livekitWebhook(calls: Calls): RequestHandler[] {
  return [
    express.text({ type: () => true, limit: '200kb' }),
    async (req, res) => {
      const ok = typeof req.body === 'string' && (await calls.webhook(req.body, req.get('Authorization')));
      res.status(ok ? 200 : 401).end();
    },
  ];
}
