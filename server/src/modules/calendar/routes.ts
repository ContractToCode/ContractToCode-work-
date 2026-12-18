import { Router, type Request } from 'express';
import mongoose from 'mongoose';
import {
  CALENDAR_IDS,
  canEditEvent,
  canSeeCalendar,
  canSeeEvent,
  canWriteCalendar,
  isFounderLevel,
  sectionOf,
  type Actor,
  type CalendarId,
} from '@hub/shared/roles.ts';
import { daysBetween, istDate, istDayEnd, istDayStart } from '@hub/shared/updates.ts';
import { eventRangeSchema, eventSchema, objectIdSchema } from '@hub/shared/schemas.ts';
import type { CalendarEvent, CalendarMarker } from '@hub/shared/types.ts';
import { HttpError, forbidden, notFound, parse } from '../../http/errors.ts';
import { CalendarEventModel, DailyUpdate, Task, User, type EventDoc } from '../../db/models.ts';
import { requireAuth } from '../../auth/middleware.ts';
import type { Realtime } from '../../realtime/io.ts';
import { personRef } from '../updates/shared.ts';

const t = mongoose.trusted;
/** Month view shows up to 6 weeks; allow a little more. */
const MAX_RANGE_DAYS = 62;

const evActor = (e: EventDoc) => ({
  calendar: e.calendar as CalendarId,
  attendeeIds: e.attendeeIds.map(String),
  createdBy: String(e.createdBy),
});

function roomsFor(calendar: string, attendeeIds: string[]): string[] {
  const rooms =
    calendar === 'company' || calendar === 'holiday' ? ['everyone'] : ['founders', `section:${calendar}`];
  return [...rooms, ...attendeeIds.map((id) => `user:${id}`)];
}

export function calendarRoutes(realtime: Realtime): Router {
  const r = Router();
  r.use(requireAuth);

  const changed = (e: EventDoc, before?: { calendar: string; attendeeIds: string[] }) => {
    const rooms = new Set([
      ...roomsFor(e.calendar, e.attendeeIds.map(String)),
      ...(before ? roomsFor(before.calendar, before.attendeeIds) : []),
    ]);
    realtime.notify([...rooms], 'event:changed', {});
  };

  async function serialize(events: EventDoc[], actor: Actor): Promise<CalendarEvent[]> {
    const ids = [...new Set(events.flatMap((e) => e.attendeeIds.map(String)))];
    const users = ids.length ? await User.find({ _id: t({ $in: ids }) }) : [];
    const people = new Map(users.map((u) => [u.id as string, u]));
    return events.map((e) => ({
      id: e.id as string,
      calendar: e.calendar as CalendarId,
      title: e.title,
      allDay: e.allDay,
      start: e.start.toISOString(),
      end: e.end.toISOString(),
      note: e.note,
      attendees: e.attendeeIds.flatMap((id) => {
        const u = people.get(String(id));
        return u ? [personRef(u)] : [];
      }),
      canEdit: canEditEvent(actor, evActor(e)),
    }));
  }

  async function load(req: Request): Promise<EventDoc> {
    const e = await CalendarEventModel.findById(parse(objectIdSchema, req.params.id));
    if (!e || !canSeeEvent(req.auth!.actor, evActor(e))) throw notFound('That event');
    return e;
  }

  async function checkAttendees(ids: string[]): Promise<mongoose.Types.ObjectId[]> {
    const uniq = [...new Set(ids)];
    if (!uniq.length) return [];
    const found = await User.find({ _id: t({ $in: uniq }), status: 'active' }, { _id: 1 });
    if (found.length !== uniq.length) {
      throw new HttpError(400, 'VALIDATION', 'Someone in the list can’t be invited.', { attendeeIds: 'Someone in the list can’t be invited.' });
    }
    return found.map((u) => u._id as mongoose.Types.ObjectId);
  }

  /** All-day events are stored as whole IST days: start of the first day to end of the last. */
  function normalise(input: { allDay: boolean; start: string; end: string }) {
    if (!input.allDay) return { start: new Date(input.start), end: new Date(input.end) };
    const first = istDate(new Date(input.start));
    const last = istDate(new Date(new Date(input.end).getTime() - 1));
    return { start: istDayStart(first), end: istDayEnd(last < first ? first : last) };
  }

  r.get('/', async (req, res) => {
    const actor = req.auth!.actor;
    const { from, to } = parse(eventRangeSchema, req.query);
    const span = daysBetween(from, to);
    if (span < 0 || span > MAX_RANGE_DAYS) {
      throw new HttpError(400, 'VALIDATION', `Ask for at most ${MAX_RANGE_DAYS} days at a time.`);
    }
    const start = istDayStart(from);
    const end = istDayEnd(to);
    const calendars = CALENDAR_IDS.filter((c) => canSeeCalendar(actor, c));
    const me = new mongoose.Types.ObjectId(actor.id);
    const events = await CalendarEventModel.find({
      start: t({ $lt: end }),
      end: t({ $gt: start }),
      $or: [{ calendar: t({ $in: calendars }) }, { attendeeIds: me }],
    })
      .sort({ start: 1 })
      .limit(1000);

    // Deadlines: open tasks you can see, due in range.
    const founder = isFounderLevel(actor.role);
    const taskScope = founder ? {} : { $or: [{ section: sectionOf(actor.role) }, { assigneeId: me }] };
    const due = await Task.find({
      ...taskScope,
      status: t({ $ne: 'done' }),
      dueDate: t({ $gte: from, $lte: to }),
    }).limit(500);
    // Blockers from posted daily updates: founders see everyone's, others only their own.
    const blockers = await DailyUpdate.find({
      ...(founder ? {} : { userId: me }),
      status: 'posted',
      date: t({ $gte: from, $lte: to }),
      blockers: t({ $nin: ['', null] }),
    }).limit(500);
    const ids = [...new Set([...due.map((x) => String(x.assigneeId)), ...blockers.map((b) => String(b.userId))])];
    const users = ids.length ? await User.find({ _id: t({ $in: ids }) }) : [];
    const people = new Map(users.map((u) => [u.id as string, personRef(u)]));
    const markers: CalendarMarker[] = [];
    for (const x of due) {
      const person = people.get(String(x.assigneeId));
      if (person) markers.push({ kind: 'deadline', date: x.dueDate!, title: x.title, person, link: `/tasks?task=${x.id as string}` });
    }
    for (const b of blockers) {
      const person = people.get(String(b.userId));
      if (!person || !b.blockers.trim()) continue;
      const link = founder ? `/dashboard?date=${b.date}` : '/my-day';
      markers.push({ kind: 'blocker', date: b.date, title: b.blockers.trim().split('\n')[0]!.slice(0, 120), person, link });
    }
    res.json({ events: await serialize(events, actor), markers });
  });

  r.get('/people', async (_req, res) => {
    const users = await User.find({ status: 'active' }).sort({ name: 1 });
    res.json({ people: users.map(personRef) });
  });

  r.post('/', async (req, res) => {
    const actor = req.auth!.actor;
    const input = parse(eventSchema, req.body);
    const calendar = input.calendar as CalendarId;
    if (!canWriteCalendar(actor, calendar)) throw forbidden();
    const attendeeIds = await checkAttendees(input.attendeeIds);
    const e = await CalendarEventModel.create({
      calendar,
      title: input.title,
      allDay: input.allDay,
      ...normalise(input),
      note: input.note,
      attendeeIds,
      createdBy: req.auth!.user._id,
    });
    changed(e);
    res.status(201).json({ event: (await serialize([e], actor))[0] });
  });

  r.patch('/:id', async (req, res) => {
    const actor = req.auth!.actor;
    const e = await load(req);
    if (!canEditEvent(actor, evActor(e))) throw forbidden();
    const input = parse(eventSchema, req.body);
    const calendar = input.calendar as CalendarId;
    if (!canWriteCalendar(actor, calendar)) throw forbidden();
    const before = { calendar: e.calendar, attendeeIds: e.attendeeIds.map(String) };
    const attendeeIds = await checkAttendees(input.attendeeIds);
    Object.assign(e, { calendar, title: input.title, allDay: input.allDay, note: input.note, attendeeIds, ...normalise(input) });
    await e.save();
    changed(e, before);
    res.json({ event: (await serialize([e], actor))[0] });
  });

  r.delete('/:id', async (req, res) => {
    const e = await load(req);
    if (!canEditEvent(req.auth!.actor, evActor(e))) throw forbidden();
    await e.deleteOne();
    changed(e);
    res.json({ ok: true });
  });

  return r;
}

