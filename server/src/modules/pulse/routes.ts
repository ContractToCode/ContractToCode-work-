import { Router } from 'express';
import type { Pulse } from '@hub/shared/types.ts';
import { requireAuth } from '../../auth/middleware.ts';
import type { Calls } from '../../calls/service.ts';
import { chatStamp } from '../chat/routes.ts';

/** "Anything new?" in one small request, asked every few seconds where there is no live connection (Vercel). */
export function pulseRoutes(calls: Calls): Router {
  const r = Router();
  r.use(requireAuth);
  r.get('/', async (req, res) => {
    const actor = req.auth!.actor;
    const [active, chat] = await Promise.all([calls.active(actor), chatStamp(actor)]);
    const pulse: Pulse = { calls: { enabled: calls.enabled, calls: active }, chat };
    res.json(pulse);
  });
  return r;
}
