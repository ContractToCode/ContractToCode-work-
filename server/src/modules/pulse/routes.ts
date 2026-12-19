import { createHash } from 'node:crypto';
import { Router } from 'express';
import { canSeeSection, sectionOf, type Actor } from '@hub/shared/roles.ts';
import type { Pulse } from '@hub/shared/types.ts';
import { requireAuth } from '../../auth/middleware.ts';
import type { Calls } from '../../calls/service.ts';
import { User } from '../../db/models.ts';
import type { Realtime } from '../../realtime/io.ts';
import { chatStamp } from '../chat/routes.ts';
import { roleOf } from '../updates/shared.ts';

/** "Anything new?" in one small request, asked every few seconds where there is no live connection (Vercel). */
export function pulseRoutes(calls: Calls, realtime: Realtime): Router {
  const r = Router();
  r.use(requireAuth);

  /** Changes when someone whose online status this person may see comes or goes. */
  async function onlineStamp(actor: Actor): Promise<string> {
    if (!realtime.presence) return '';
    const people = await User.find({ status: 'active' }, { role: 1 }).sort({ _id: 1 });
    const ids = people
      .filter((u) => canSeeSection(actor, sectionOf(roleOf(u))) && realtime.isOnline(u.id as string))
      .map((u) => u.id as string);
    return createHash('sha256').update(ids.join()).digest('base64url').slice(0, 12);
  }

  r.get('/', async (req, res) => {
    const { actor, session } = req.auth!;
    await realtime.presence?.beat(session);
    const [active, chat, online] = await Promise.all([calls.active(actor), chatStamp(actor), onlineStamp(actor)]);
    const pulse: Pulse = { calls: { enabled: calls.enabled, calls: active }, chat, online };
    res.json(pulse);
  });
  return r;
}
