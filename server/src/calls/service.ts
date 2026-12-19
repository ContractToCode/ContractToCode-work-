import mongoose from 'mongoose';
import { canJoinCall, sectionOf, type Actor, type SectionId } from '@hub/shared/roles.ts';
import { CALL_FREE_MINUTES, CALL_RING_SECONDS, CALL_WARN_AT } from '@hub/shared/calls.ts';
import { channelName } from '@hub/shared/chat.ts';
import type { ActiveCall, CallTicket, CallUsage } from '@hub/shared/types.ts';
import {
  Call,
  CallGrant,
  CallVisit,
  Channel,
  Session,
  User,
  type ChannelDoc,
  type UserDoc,
} from '../db/models.ts';
import { HttpError } from '../http/errors.ts';
import { chanActor, channelRooms } from '../modules/chat/channels.ts';
import { personRef, roleOf } from '../modules/updates/shared.ts';
import type { Realtime } from '../realtime/io.ts';
import type { CallBackend, InRoom } from './livekit.ts';

const t = mongoose.trusted;
const ROOM = /^channel-([0-9a-f]{24})$/;
const roomOf = (channelId: string) => `channel-${channelId}`;
/** Webhooks tell us at once; this catches anything they miss (and covers LiveKit not reaching a dev machine). */
const CHECK_EVERY_MS = 15_000;
/** A pass works for two minutes: until then someone may still turn up with it. */
const PASS_MS = 3 * 60_000;
const READ_CHECK_MS = 5_000;
const logFailure = (err: unknown) => console.error('Call check failed:', (err as Error).message);

export interface Calls {
  enabled: boolean;
  url: string | null;
  active(actor: Actor): Promise<ActiveCall[]>;
  join(channel: ChannelDoc, user: UserDoc, sessionId: string): Promise<CallTicket>;
  /** Stop ringing for this person, on all their devices. */
  decline(channel: ChannelDoc, userId: string): Promise<void>;
  usage(): Promise<CallUsage>;
  /** Returns false when the signature is wrong. */
  webhook(body: string, authHeader: string | undefined): Promise<boolean>;
  /** Compare every live call with LiveKit now. */
  check(): Promise<void>;
  stop(): void;
}

/**
 * Calls. LiveKit is the truth about who is connected: every event just makes us compare that room with the
 * database, so a missed, repeated or out-of-order event can't leave a wrong state behind. The same comparison
 * removes anyone who may no longer be there.
 */
export interface CallOptions {
  /** Compare every 15 s (an always-on server). */
  poll: boolean;
  /** Where nothing runs between requests (Vercel): compare when someone asks which calls are on… */
  checkOnRead?: boolean;
  /** …and hand over work that must finish after the answer has been sent. */
  keepAlive?: (work: Promise<unknown>) => void;
}

export function createCalls(backend: CallBackend | null, realtime: Realtime, opts: CallOptions): Calls {
  /** Rooms where LiveKit didn't confirm something: looked at again even if no call is open. */
  const expected = new Map<string, number>();
  const syncs = new Map<string, { again: boolean; gone: Set<string>; done: Promise<void> }>();

  /** May this person be connected right now? Asked on every comparison, not only when joining. */
  async function mayStay({ identity: userId, grant: pass }: InRoom, c: ChannelDoc): Promise<boolean> {
    if (!mongoose.isValidObjectId(userId) || !mongoose.isValidObjectId(pass)) return false;
    const [user, grant] = await Promise.all([
      User.findById(userId),
      CallGrant.findOne({ _id: pass, userId, channelId: c._id }),
    ]);
    if (!user || user.status !== 'active' || user.mustChangePassword || !grant) return false;
    if (grant.sessionVersion !== user.sessionVersion) return false;
    if (!canJoinCall({ id: userId, role: roleOf(user) }, chanActor(c))) return false;
    const session = await Session.findById(grant.sessionId);
    return Boolean(
      session && session.expiresAt.getTime() > Date.now() && session.absoluteExpiresAt.getTime() > Date.now(),
    );
  }

  /** If LiveKit doesn't confirm (it also complains when they've just left), look again in a second. */
  async function putOut(channelId: string, userId: string): Promise<void> {
    try {
      await backend!.remove(roomOf(channelId), userId);
    } catch {
      lookAgain(channelId);
    }
  }
  function lookAgain(channelId: string): void {
    expected.set(channelId, Date.now() + 60_000);
    const soon = new Promise<void>((done) => {
      const timer = setTimeout(done, 1000);
      if (!opts.keepAlive) timer.unref();
    });
    const work = soon.then(() => sync(channelId)).catch(logFailure);
    opts.keepAlive?.(work);
  }

  async function compare(channelId: string, gone: Set<string>): Promise<void> {
    const c = await Channel.findById(channelId);
    if (!c || !backend) return;
    const inRoom = (await backend.people(roomOf(channelId))).filter((p) => !gone.has(p.sid));
    const present: typeof inRoom = [];
    for (const p of inRoom) {
      if (await mayStay(p, c)) present.push(p);
      else await putOut(channelId, p.identity);
    }

    let changed = false;
    let call = await Call.findOne({ channelId: c._id, open: true });
    if (!call && present.length) {
      const startedAt = new Date(Math.min(...present.map((p) => p.joinedAt.getTime())));
      call = await Call.create({ channelId: c._id, startedAt, open: true });
      changed = true;
    }
    if (!call) return;
    for (const p of present) {
      const done = await CallVisit.updateOne(
        { sid: p.sid },
        {
          $setOnInsert: { channelId: c._id, userId: p.identity, joinedAt: p.joinedAt },
          $set: { callId: call._id, leftAt: null }, // also if LiveKit had briefly lost sight of them
        },
        { upsert: true },
      );
      if (done.upsertedCount || done.modifiedCount) changed = true;
    }
    const left = await CallVisit.updateMany(
      { channelId: c._id, leftAt: null, sid: t({ $nin: present.map((p) => p.sid) }) },
      { $set: { leftAt: new Date() } },
    );
    if (left.modifiedCount) changed = true;
    if (!(await CallVisit.exists({ callId: call._id, leftAt: null }))) {
      await Call.updateOne({ _id: call._id }, { $set: { open: false, endedAt: new Date() } });
      changed = true;
    }
    if (changed) realtime.notify(channelRooms(c), 'call:changed', { channelId });
  }

  /** One comparison per room at a time; events that arrive meanwhile cause exactly one more. */
  function sync(channelId: string, goneSid = ''): Promise<void> {
    const running = syncs.get(channelId);
    if (running) {
      running.again = true;
      if (goneSid) running.gone.add(goneSid);
      return running.done;
    }
    const job = { again: false, gone: new Set(goneSid ? [goneSid] : []), done: Promise.resolve() };
    syncs.set(channelId, job);
    job.done = (async () => {
      try {
        do {
          job.again = false;
          await compare(channelId, job.gone);
        } while (job.again);
      } finally {
        syncs.delete(channelId);
      }
    })();
    return job.done;
  }
  const syncSoon = (channelId: string, goneSid?: string) => {
    const work = sync(channelId, goneSid).catch(logFailure);
    opts.keepAlive?.(work);
  };

  async function check(): Promise<void> {
    if (!backend) return;
    const now = Date.now();
    const [open, passes] = await Promise.all([
      Call.find({ open: true }, { channelId: 1 }),
      CallGrant.find({ createdAt: t({ $gte: new Date(now - PASS_MS) }) }, { channelId: 1 }),
    ]);
    for (const [id, until] of expected) if (until < now) expected.delete(id);
    const ids = new Set([...[...open, ...passes].map((c) => String(c.channelId)), ...expected.keys()]);
    await Promise.all([...ids].map((id) => sync(id)));
  }

  let lastRead = 0;
  let reading: Promise<void> | null = null;
  /** At most every 5 s, however many people ask. */
  function checkBeforeReading(): Promise<void> {
    if (Date.now() - lastRead < READ_CHECK_MS) return reading ?? Promise.resolve();
    lastRead = Date.now();
    reading = check()
      .catch(logFailure)
      .finally(() => (reading = null));
    return reading;
  }

  // Deactivated, password reset, role changed or signed out: out of the call now, not at the next check.
  realtime.onAccessChange(async ({ userId, sessionId }) => {
    if (!backend) return;
    // Looking at each room they had a pass for puts them out wherever that pass no longer holds.
    const passes = await CallGrant.find(userId ? { userId } : { sessionId }, { channelId: 1 });
    await Promise.all(
      [...new Set(passes.map((g) => String(g.channelId)))].map((id) =>
        sync(id).catch((err: unknown) => {
          logFailure(err);
          lookAgain(id);
        }),
      ),
    );
  });

  const timer =
    backend && opts.poll
      ? setInterval(
          () => void check().catch(logFailure),
          CHECK_EVERY_MS,
        )
      : null;
  timer?.unref();

  /**
   * Minutes used this month. A direct call is added when it ends: a total climbing with no call in sight would
   * tell founders that two people are in one right now.
   */
  async function usage(): Promise<CallUsage> {
    const now = new Date();
    const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)); // LiveKit counts calendar months
    const visits = await CallVisit.find(
      { joinedAt: t({ $gte: from }) },
      { joinedAt: 1, leftAt: 1, channelId: 1 },
    ).lean();
    const going = visits.filter((v) => !v.leftAt).map((v) => v.channelId);
    const dms = going.length ? await Channel.find({ _id: t({ $in: going }), kind: 'dm' }, { _id: 1 }) : [];
    const hidden = new Set(dms.map((c) => c.id as string));
    const shown = visits.filter((v) => v.leftAt || !hidden.has(String(v.channelId)));
    const minutes = shown.reduce(
      (n, v) => n + Math.ceil(Math.max(0, (v.leftAt ?? now).getTime() - v.joinedAt.getTime()) / 60_000),
      0,
    );
    return { minutes, limit: CALL_FREE_MINUTES, warn: minutes >= CALL_FREE_MINUTES * CALL_WARN_AT };
  }

  return {
    enabled: backend !== null,
    url: backend?.url ?? null,
    usage,
    check,
    stop: () => void (timer && clearInterval(timer)),

    async active(actor) {
      if (!backend) return [];
      if (opts.checkOnRead) await checkBeforeReading();
      const me = new mongoose.Types.ObjectId(actor.id);
      const open = await Call.find({ open: true }).sort({ startedAt: 1 });
      if (!open.length) return [];
      const channels = await Channel.find({
        _id: t({ $in: open.map((c) => c.channelId) }),
        $or: [{ kind: t({ $in: ['company', 'section'] }) }, { memberIds: me }],
      });
      const mine = new Map(
        channels.filter((c) => canJoinCall(actor, chanActor(c))).map((c) => [c.id as string, c]),
      );
      const visits = await CallVisit.find({ channelId: t({ $in: [...mine.keys()] }), leftAt: null }).sort({
        joinedAt: 1,
      });
      // Someone who was in a call and left isn't called back into it.
      const been = new Set(
        (await CallVisit.distinct('callId', { callId: t({ $in: open.map((c) => c._id) }), userId: me })).map(String),
      );
      const others = [...mine.values()].flatMap((c) => (c.kind === 'dm' ? c.memberIds : []));
      const users = await User.find({ _id: t({ $in: [...visits.map((v) => v.userId), ...others] }) });
      const people = new Map(users.map((u) => [u.id as string, u]));
      return open.flatMap((call): ActiveCall[] => {
        const id = String(call.channelId);
        const c = mine.get(id);
        if (!c) return [];
        const here = [
          ...new Set(visits.filter((v) => String(v.channelId) === id).map((v) => String(v.userId))),
        ];
        const inCall = here.flatMap((u) => (people.has(u) ? [personRef(people.get(u)!)] : []));
        if (!inCall.length) return [];
        const other =
          c.kind === 'dm' ? people.get(c.memberIds.map(String).find((m) => m !== actor.id) ?? '') : null;
        return [
          {
            channelId: id,
            kind: c.kind as ActiveCall['kind'],
            section: (c.section ?? null) as SectionId | null,
            name:
              c.kind === 'dm'
                ? (other?.name ?? 'Someone')
                : channelName(c.kind as 'company' | 'section', c.section as SectionId | null),
            startedAt: call.startedAt.toISOString(),
            people: inCall,
            ringing:
              Date.now() - call.startedAt.getTime() < CALL_RING_SECONDS * 1000 &&
              !here.includes(actor.id) &&
              !been.has(String(call._id)) &&
              !call.declinedBy.some((x) => String(x) === actor.id),
            declined: c.kind === 'dm' ? call.declinedBy.map(String) : [],
          },
        ];
      });
    },

    async decline(channel, userId) {
      const done = await Call.updateOne(
        { channelId: channel._id, open: true },
        { $addToSet: { declinedBy: new mongoose.Types.ObjectId(userId) } },
      );
      if (done.modifiedCount) {
        realtime.notify(channelRooms(channel), 'call:changed', { channelId: channel.id as string });
      }
    },

    async join(channel, user, sessionId) {
      if (!backend) throw new HttpError(503, 'CALLS_OFF', 'Calls aren’t set up yet.');
      const id = channel.id as string;
      const outOfMinutes = (await usage()).minutes >= CALL_FREE_MINUTES;
      try {
        await backend.openRoom(roomOf(id));
      } catch (err) {
        console.error('LiveKit refused a room:', (err as Error).message);
        throw new HttpError(
          503,
          'CALLS_DOWN',
          outOfMinutes
            ? 'This month’s free call minutes are used up. They start again on the 1st.'
            : 'Calls aren’t working right now. Try again in a minute.',
        );
      }
      const pass = await CallGrant.create({
        userId: user._id,
        channelId: channel._id,
        sessionId,
        sessionVersion: user.sessionVersion,
      });
      const token = await backend.token(roomOf(id), {
        id: user.id as string,
        name: user.name,
        section: sectionOf(roleOf(user)),
        grant: pass.id as string,
      });
      return { url: backend.url, token, outOfMinutes };
    },

    async webhook(body, authHeader) {
      if (!backend) return false;
      let e;
      try {
        e = await backend.readWebhook(body, authHeader);
      } catch {
        return false;
      }
      const channelId = ROOM.exec(e.room)?.[1];
      if (channelId) {
        const left = e.event === 'participant_left' || e.event === 'participant_connection_aborted';
        syncSoon(channelId, left ? e.sid : undefined);
      }
      return true;
    },
  };
}
