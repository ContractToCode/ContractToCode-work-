import { Router, type Request } from 'express';
import mongoose from 'mongoose';
import { canSeeUpdateThread, isFounderLevel, sectionOf } from '@hub/shared/roles.ts';
import { metricsFor, istDate } from '@hub/shared/updates.ts';
import { discussSchema, objectIdSchema, postUpdateSchema, replySchema, saveUpdateSchema } from '@hub/shared/schemas.ts';
import type { MyUpdate, Reply } from '@hub/shared/types.ts';
import { HttpError, notFound, parse } from '../../http/errors.ts';
import { Channel, DailyUpdate, Message, Notification, UpdateReply, User, type DailyUpdateDoc } from '../../db/models.ts';
import { channelRooms } from '../chat/channels.ts';
import { requireAuth } from '../../auth/middleware.ts';
import type { Realtime } from '../../realtime/io.ts';
import { personRef, repliesFor, roleOf } from './shared.ts';

/** Updates are editable until 23:59 IST of their own day. */
function assertToday(date: string): string {
  const today = istDate();
  if (date !== today) {
    throw new HttpError(409, 'DAY_ENDED', 'That day is over, so its update can’t change any more. Reload to start today’s.');
  }
  return today;
}

function toMyUpdate(date: string, u: DailyUpdateDoc | null, replies: Reply[]): MyUpdate {
  if (!u) {
    return { id: null, date, status: 'none', done: '', next: '', blockers: '', metrics: {}, savedAt: null, postedAt: null, replies: [] };
  }
  return {
    id: u.id as string,
    date,
    status: u.status === 'posted' ? 'posted' : 'draft',
    done: u.done,
    next: u.next,
    blockers: u.blockers,
    metrics: (u.metrics ?? {}) as Record<string, number>,
    savedAt: u.updatedAt.toISOString(),
    postedAt: u.postedAt?.toISOString() ?? null,
    replies,
  };
}

/** Rooms that care when this update changes: founders and the owner's section. Payload has no content. */
function changed(realtime: Realtime, u: DailyUpdateDoc) {
  realtime.notify(['founders', `section:${u.section}`], 'update:changed', { date: u.date, section: u.section });
}

const EMIT_EVERY_MS = 10_000;
const REPLIES_PER_MINUTE = 20;

export function updatesRoutes(realtime: Realtime): Router {
  const r = Router();
  r.use(requireAuth);

  // Autosave after posting tells founders at most every 10 s per person (plus one trailing event), so one
  // person typing doesn't make every viewer refetch every second.
  const lastEmit = new Map<string, number>();
  const trailing = new Map<string, ReturnType<typeof setTimeout>>();
  function changedThrottled(u: DailyUpdateDoc) {
    const key = String(u.userId);
    const wait = (lastEmit.get(key) ?? 0) + EMIT_EVERY_MS - Date.now();
    if (wait <= 0) {
      lastEmit.set(key, Date.now());
      return changed(realtime, u);
    }
    if (trailing.has(key)) return;
    const t = setTimeout(() => {
      trailing.delete(key);
      lastEmit.set(key, Date.now());
      changed(realtime, u);
    }, wait);
    t.unref();
    trailing.set(key, t);
  }

  // Per-person reply limit, so a stuck key or a script can't flood someone with notifications.
  const replyTimes = new Map<string, number[]>();
  function checkReplyRate(userId: string) {
    const now = Date.now();
    const recent = (replyTimes.get(userId) ?? []).filter((t) => now - t < 60_000);
    if (recent.length >= REPLIES_PER_MINUTE) {
      throw new HttpError(429, 'RATE_LIMITED', 'That’s a lot of replies in a minute. Wait a moment and try again.');
    }
    recent.push(now);
    replyTimes.set(userId, recent);
  }

  r.get('/me/today', async (req, res) => {
    const date = istDate();
    const u = await DailyUpdate.findOne({ userId: req.auth!.user._id, date });
    const replies = u ? ((await repliesFor([u._id])).get(u.id as string) ?? []) : [];
    res.json({ update: toMyUpdate(date, u, replies) });
  });

  // Autosave. Works before and after posting, until the IST day ends (the date is always today, server time).
  r.put('/me/today', async (req, res) => {
    const input = parse(saveUpdateSchema, req.body);
    const user = req.auth!.user;
    const role = roleOf(user);
    const allowed = new Map(metricsFor(role).map((m) => [m.key, m]));
    const metrics: Record<string, number> = {};
    const fields: Record<string, string> = {};
    for (const [key, value] of Object.entries(input.metrics)) {
      const def = allowed.get(key);
      if (!def) fields[`metrics.${key}`] = 'Not a number your role reports.';
      else if (value > def.max || (value / def.step) % 1 !== 0) fields[`metrics.${key}`] = `Use 0 to ${def.max}.`;
      else metrics[key] = value;
    }
    if (Object.keys(fields).length) throw new HttpError(400, 'VALIDATION', 'Check the highlighted numbers.', fields);

    const date = assertToday(input.date);
    const before = await DailyUpdate.findOne({ userId: user._id, date });
    if (before?.status === 'posted' && !input.done.trim()) {
      // Posted updates keep "What I did today" — founders already rely on it.
      throw new HttpError(400, 'VALIDATION', 'A posted update needs “What I did today”.', {
        done: 'A posted update needs “What I did today”.',
      });
    }
    const u = await DailyUpdate.findOneAndUpdate(
      { userId: user._id, date },
      {
        // Section follows the person's current role, so a mid-day role change files the update correctly.
        $set: { done: input.done, next: input.next, blockers: input.blockers, metrics, section: sectionOf(role) },
        $setOnInsert: { status: 'draft' },
      },
      { upsert: true, returnDocument: 'after' },
    );
    const visibleChange =
      !before ||
      before.done !== u.done ||
      before.next !== u.next ||
      before.blockers !== u.blockers ||
      before.section !== u.section ||
      JSON.stringify(before.metrics ?? {}) !== JSON.stringify(u.metrics ?? {});
    if (u.status === 'posted' && visibleChange) changedThrottled(u);
    const replies = (await repliesFor([u._id])).get(u.id as string) ?? [];
    res.json({ update: toMyUpdate(date, u, replies) });
  });

  r.post('/me/today/post', async (req, res) => {
    const date = assertToday(parse(postUpdateSchema, req.body).date);
    const u = await DailyUpdate.findOne({ userId: req.auth!.user._id, date });
    if (!u || !u.done.trim()) {
      throw new HttpError(400, 'VALIDATION', 'Write what you did today before posting.', {
        done: 'Write what you did today before posting.',
      });
    }
    const section = sectionOf(roleOf(req.auth!.user));
    if (u.status !== 'posted' || u.section !== section) {
      if (u.status !== 'posted') u.postedAt = new Date();
      u.status = 'posted';
      u.section = section;
      await u.save();
    }
    changed(realtime, u);
    const replies = (await repliesFor([u._id])).get(u.id as string) ?? [];
    res.json({ update: toMyUpdate(date, u, replies) });
  });

  async function loadThread(req: Request): Promise<DailyUpdateDoc> {
    const id = parse(objectIdSchema, req.params.id);
    const u = await DailyUpdate.findById(id);
    // Same answer whether it doesn't exist or isn't yours: no probing for other people's updates.
    if (!u || u.status !== 'posted' || !canSeeUpdateThread(req.auth!.actor, String(u.userId))) {
      throw notFound('That update');
    }
    return u;
  }

  r.get('/:id/replies', async (req, res) => {
    const u = await loadThread(req);
    res.json({ replies: (await repliesFor([u._id])).get(u.id as string) ?? [] });
  });

  // Replies stay under the update: only its owner and founders can read or write them.
  r.post('/:id/replies', async (req, res) => {
    const u = await loadThread(req);
    const { text } = parse(replySchema, req.body);
    const author = req.auth!.user;
    checkReplyRate(author.id as string);
    const reply = await UpdateReply.create({ updateId: u._id, updateOwnerId: u.userId, authorId: author._id, text });

    const ownerId = String(u.userId);
    const authorIsOwner = author.id === ownerId;
    // Founder replied → tell the owner. Owner answered → tell the founders already in the thread.
    const recipients = authorIsOwner
      ? (await UpdateReply.distinct('authorId', { updateId: u._id })).map(String).filter((id) => id !== ownerId)
      : [ownerId];
    const stillActive = await User.find({ _id: mongoose.trusted({ $in: recipients }), status: 'active' });
    const link = authorIsOwner ? `/dashboard?date=${u.date}` : '/my-day';
    const notified = stillActive.filter((p) => (authorIsOwner ? isFounderLevel(roleOf(p)) : true));
    await Notification.insertMany(
      notified.map((p) => ({
        userId: p._id,
        kind: 'reply',
        refId: u._id,
        actorId: author._id,
        text: authorIsOwner ? `${author.name} answered your reply` : `${author.name} replied to your update`,
        link,
      })),
    );
    for (const p of notified) realtime.notify([`user:${p.id as string}`], 'notification:new', { kind: 'reply' });
    realtime.notify(['founders', `user:${ownerId}`], 'update:reply', { updateId: u.id as string, date: u.date });

    const owner = await User.findById(u.userId);
    res.status(201).json({
      reply: { id: reply.id as string, author: personRef(author), text: reply.text, createdAt: reply.createdAt.toISOString() },
      ownerName: owner?.name ?? '',
    });
  });

  /**
   * "Discuss in chat" (owner's rule): a founder chooses to post about an update in that person's section channel.
   * The message links to the update but never quotes it — section teammates don't see each other's blocker text.
   */
  r.post('/:id/discuss', async (req, res) => {
    const u = await loadThread(req);
    const me = req.auth!.user;
    if (!isFounderLevel(req.auth!.actor.role)) {
      throw new HttpError(403, 'FORBIDDEN', 'Only founders can take an update to chat.');
    }
    const { text } = parse(discussSchema, req.body);
    const owner = await User.findById(u.userId);
    if (!owner) throw notFound('That update');
    const section = sectionOf(roleOf(owner));
    checkReplyRate(me.id as string);
    const channel = await Channel.findOne({ key: `section:${section}` });
    if (!channel) throw notFound('That channel');
    const first = owner.name.trim().split(/\s+/)[0] ?? owner.name;
    const day = new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }).format(
      new Date(`${u.date}T12:00:00Z`),
    );
    await Message.create({
      channelId: channel._id,
      authorId: me._id,
      text: text || `Let’s talk about ${first}’s update here.`,
      about: { label: `About ${first}’s update · ${day}`, link: `/sections/${section}?date=${u.date}` },
    });
    realtime.notify(channelRooms(channel), 'message:new', { channelId: channel.id as string });
    res.status(201).json({ channelId: channel.id as string });
  });

  return r;
}
