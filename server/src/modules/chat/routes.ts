import { createHash } from 'node:crypto';
import { Router, type Request } from 'express';
import mongoose, { type Types } from 'mongoose';
import { canSeeChannel, canSeeSection, sectionOf, type Actor, type SectionId } from '@hub/shared/roles.ts';
import { CHAT_PAGE, channelName } from '@hub/shared/chat.ts';
import { dmSchema, markChannelReadSchema, messageSchema, messagesPageSchema, objectIdSchema } from '@hub/shared/schemas.ts';
import type { ChannelSummary, ChatMessage } from '@hub/shared/types.ts';
import { HttpError, notFound, parse } from '../../http/errors.ts';
import { Channel, ChannelRead, Message, User, type ChannelDoc, type MessageDoc, type UserDoc } from '../../db/models.ts';
import { requireAuth } from '../../auth/middleware.ts';
import type { Realtime } from '../../realtime/io.ts';
import { personRef, roleOf } from '../updates/shared.ts';
import { chanActor, channelRooms } from './channels.ts';

const t = mongoose.trusted;
const MESSAGES_PER_MINUTE = 30;
const DMS_PER_MINUTE = 20;
const UNREAD_CAP = 100; // the app shows "99+" from 100
const isDuplicateKey = (err: unknown) => (err as { code?: number } | null)?.code === 11000;

/** Moves a read marker forward, never back — safe with several tabs reporting at once. True if it moved. */
async function advanceRead(userId: Types.ObjectId, channelId: Types.ObjectId, lastReadId: Types.ObjectId): Promise<boolean> {
  const run = () => ChannelRead.updateOne({ userId, channelId }, { $max: { lastReadId } }, { upsert: true });
  const done = await run().catch((err: unknown) => {
    if (isDuplicateKey(err)) return run(); // two first reads at once: the other one created the row
    throw err;
  });
  return done.modifiedCount + done.upsertedCount > 0;
}

async function visibleChannels(actor: Actor): Promise<ChannelDoc[]> {
  const me = new mongoose.Types.ObjectId(actor.id);
  const all = await Channel.find({ $or: [{ kind: t({ $in: ['company', 'section'] }) }, { memberIds: me }] });
  return all.filter((c) => canSeeChannel(actor, chanActor(c)));
}

/** Changes when a message arrives in a channel this person can read, or they read one on another device. */
export async function chatStamp(actor: Actor): Promise<string> {
  const channels = await visibleChannels(actor);
  const ids = channels.map((c) => c._id);
  const [last, reads] = await Promise.all([
    Message.findOne({ channelId: t({ $in: ids }) }, { _id: 1 }).sort({ _id: -1 }),
    ChannelRead.find({ userId: new mongoose.Types.ObjectId(actor.id), channelId: t({ $in: ids }) }, { lastReadId: 1 }).sort({ channelId: 1 }),
  ]);
  const read = createHash('sha256').update(reads.map((x) => String(x.lastReadId)).join()).digest('base64url').slice(0, 12);
  return `${channels.length}.${last?.id ?? ''}.${read}`;
}

export function chatRoutes(realtime: Realtime): Router {
  const r = Router();
  r.use(requireAuth);

  const recentByKey = new Map<string, number[]>();
  function checkRate(kind: 'message' | 'dm', userId: string, perMinute: number) {
    const key = `${kind}:${userId}`;
    const now = Date.now();
    const recent = (recentByKey.get(key) ?? []).filter((x) => now - x < 60_000);
    if (recent.length >= perMinute) {
      throw new HttpError(429, 'RATE_LIMITED', 'That’s a lot of messages in a minute. Wait a moment and try again.');
    }
    recent.push(now);
    recentByKey.set(key, recent);
  }

  async function load(req: Request): Promise<ChannelDoc> {
    const c = await Channel.findById(parse(objectIdSchema, req.params.id));
    // Same answer for "doesn't exist" and "not yours".
    if (!c || !canSeeChannel(req.auth!.actor, chanActor(c))) throw notFound('That channel');
    return c;
  }

  /** Online status follows the same rule as the section page: founders see everyone, others only their section. */
  const onlineFor = (actor: Actor, u: UserDoc): boolean | null =>
    canSeeSection(actor, sectionOf(roleOf(u))) ? realtime.isOnline(u.id as string) : null;

  async function summaries(actor: Actor, channels: ChannelDoc[]): Promise<ChannelSummary[]> {
    const me = new mongoose.Types.ObjectId(actor.id);
    // Everyone in one query (a small team): DM partners, member counts and the authors of last messages.
    const [reads, everyone] = await Promise.all([
      ChannelRead.find({ userId: me, channelId: t({ $in: channels.map((c) => c._id) }) }),
      User.find({}),
    ]);
    const lastRead = new Map(reads.map((x) => [String(x.channelId), x.lastReadId]));
    const people = new Map(everyone.map((u) => [u.id as string, u]));
    const active = everyone.filter((u) => u.status === 'active');
    // Section channels are read by that section plus founders.
    const inSection = (s: SectionId) => active.filter((u) => sectionOf(roleOf(u)) === s).length;
    // A new person starts at zero unread: nothing from before they joined counts.
    const joined = mongoose.Types.ObjectId.createFromTime(Math.floor((people.get(actor.id)?.createdAt.getTime() ?? 0) / 1000));

    const out = await Promise.all(
      channels.map(async (c): Promise<ChannelSummary | null> => {
        const [unread, last] = await Promise.all([
          Message.countDocuments({
            channelId: c._id,
            authorId: t({ $ne: me }),
            _id: t({ $gt: lastRead.get(c.id as string) ?? joined }),
          }).limit(UNREAD_CAP),
          Message.findOne({ channelId: c._id }).sort({ _id: -1 }),
        ]);
        let with_: ChannelSummary['with'] = null;
        if (c.kind === 'dm') {
          const other = people.get(c.memberIds.map(String).find((id) => id !== actor.id) ?? '');
          if (!other) return null;
          with_ = { ...personRef(other), online: onlineFor(actor, other), active: other.status === 'active' };
        }
        const memberCount =
          c.kind === 'company'
            ? active.length
            : c.kind === 'section'
              ? inSection(c.section as SectionId) + (c.section === 'founders' ? 0 : inSection('founders'))
              : 2;
        return {
          id: c.id as string,
          kind: c.kind as ChannelSummary['kind'],
          section: (c.section ?? null) as SectionId | null,
          name: c.kind === 'dm' ? with_!.name : channelName(c.kind as 'company' | 'section', c.section as SectionId | null),
          with: with_,
          memberCount,
          unread,
          last: last
            ? {
                id: last.id as string,
                text: last.text.slice(0, 140),
                author: people.get(String(last.authorId))?.name ?? 'Someone',
                by: people.has(String(last.authorId)) ? personRef(people.get(String(last.authorId))!) : null,
                at: last.createdAt.toISOString(),
              }
            : null,
        };
      }),
    );
    return out.filter((x): x is ChannelSummary => x !== null);
  }

  async function toMessages(docs: MessageDoc[]): Promise<ChatMessage[]> {
    const ids = [...new Set(docs.map((m) => String(m.authorId)))];
    const users = ids.length ? await User.find({ _id: t({ $in: ids }) }) : [];
    const people = new Map(users.map((u) => [u.id as string, u]));
    return docs.flatMap((m) => {
      const a = people.get(String(m.authorId));
      if (!a) return [];
      const about = m.about?.label && m.about.link ? { label: m.about.label, link: m.about.link } : null;
      return [{ id: m.id as string, author: personRef(a), text: m.text, createdAt: m.createdAt.toISOString(), about }];
    });
  }

  r.get('/', async (req, res) => {
    const actor = req.auth!.actor;
    res.json({ channels: await summaries(actor, await visibleChannels(actor)) });
  });

  /** People you can start a direct message with (everyone active; DMs cross sections by design). */
  r.get('/people', async (req, res) => {
    const users = await User.find({ status: 'active', _id: t({ $ne: new mongoose.Types.ObjectId(req.auth!.actor.id) }) }).sort({ name: 1 });
    res.json({ people: users.map((u) => ({ ...personRef(u), online: onlineFor(req.auth!.actor, u) })) });
  });

  r.post('/dm', async (req, res) => {
    const actor = req.auth!.actor;
    const { userId } = parse(dmSchema, req.body);
    if (userId === actor.id) throw new HttpError(400, 'VALIDATION', 'Pick someone else.');
    const other = await User.findById(userId);
    if (!other || other.status !== 'active') throw new HttpError(400, 'VALIDATION', 'That person can’t receive messages.');
    checkRate('dm', actor.id, DMS_PER_MINUTE);
    const members = [actor.id, other.id as string].sort();
    const key = `dm:${members.join(':')}`;
    const c = await Channel.findOneAndUpdate(
      { key },
      { $setOnInsert: { key, kind: 'dm', section: null, memberIds: members.map((m) => new mongoose.Types.ObjectId(m)) } },
      { upsert: true, returnDocument: 'after' },
    );
    res.json({ channel: (await summaries(actor, [c]))[0] });
  });

  r.get('/:id/messages', async (req, res) => {
    const c = await load(req);
    const { before } = parse(messagesPageSchema, req.query);
    const docs = await Message.find({ channelId: c._id, ...(before ? { _id: t({ $lt: new mongoose.Types.ObjectId(before) }) } : {}) })
      .sort({ _id: -1 })
      .limit(CHAT_PAGE + 1);
    const more = docs.length > CHAT_PAGE;
    res.json({ messages: await toMessages(docs.slice(0, CHAT_PAGE).reverse()), more });
  });

  r.post('/:id/messages', async (req, res) => {
    const c = await load(req);
    const { text, clientId } = parse(messageSchema, req.body);
    const me = req.auth!.user;
    if (c.kind === 'dm') {
      const otherId = c.memberIds.map(String).find((id) => id !== (me.id as string));
      const other = otherId ? await User.findById(otherId, { status: 1 }) : null;
      if (!other || other.status !== 'active') {
        throw new HttpError(409, 'INACTIVE', 'This person’s account is deactivated, so they can’t get messages.');
      }
    }
    checkRate('message', me.id as string, MESSAGES_PER_MINUTE);
    const m = await Message.create({ channelId: c._id, authorId: me._id, text, clientId }).catch(async (err: unknown) => {
      // A retry of a message that did arrive: answer with the saved one instead of posting it again.
      const saved = clientId && isDuplicateKey(err) ? await Message.findOne({ authorId: me._id, clientId, channelId: c._id }) : null;
      if (!saved) throw err;
      return saved;
    });
    await advanceRead(me._id, c._id, m._id); // your own message counts as read
    realtime.notify(channelRooms(c), 'message:new', { channelId: c.id as string });
    res.status(201).json({ message: (await toMessages([m]))[0] });
  });

  r.post('/:id/read', async (req, res) => {
    const c = await load(req);
    const { lastId } = parse(markChannelReadSchema, req.body);
    const me = req.auth!.user;
    const msg = await Message.findOne({ _id: lastId, channelId: c._id }, { _id: 1 });
    if (!msg) throw notFound('That message');
    const moved = await advanceRead(me._id, c._id, msg._id as Types.ObjectId);
    // Other tabs only need to know when something changed.
    if (moved) realtime.notify([`user:${me.id as string}`], 'channel:read', { channelId: c.id as string });
    res.json({ ok: true });
  });

  return r;
}
