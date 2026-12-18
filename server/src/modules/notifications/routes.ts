import { Router } from 'express';
import mongoose from 'mongoose';
import { markReadSchema } from '@hub/shared/schemas.ts';
import type { NotificationItem } from '@hub/shared/types.ts';
import { parse } from '../../http/errors.ts';
import { Notification } from '../../db/models.ts';
import { requireAuth } from '../../auth/middleware.ts';

export function notificationRoutes(): Router {
  const r = Router();
  r.use(requireAuth);

  // Only ever your own notifications.
  r.get('/', async (req, res) => {
    const userId = req.auth!.user._id;
    const [items, unread] = await Promise.all([
      Notification.find({ userId }).sort({ createdAt: -1 }).limit(30),
      Notification.countDocuments({ userId, readAt: null }),
    ]);
    const list: NotificationItem[] = items.map((n) => ({
      id: n.id as string,
      kind: 'reply',
      text: n.text,
      link: n.link,
      createdAt: n.createdAt.toISOString(),
      read: n.readAt !== null,
    }));
    res.json({ notifications: list, unread });
  });

  // Mark some (ids) or all of your notifications as read.
  r.post('/read', async (req, res) => {
    const { ids } = parse(markReadSchema, req.body);
    const filter = { userId: req.auth!.user._id, readAt: null, ...(ids ? { _id: mongoose.trusted({ $in: ids }) } : {}) };
    await Notification.updateMany(filter, { $set: { readAt: new Date() } });
    res.json({ ok: true });
  });

  return r;
}
