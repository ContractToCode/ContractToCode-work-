import { Router, type Request } from 'express';
import mongoose from 'mongoose';
import { canManageLeads, canSeeDealAmounts, canSeeLead, isFounderLevel, sectionOf, type Actor } from '@hub/shared/roles.ts';
import { daysBetween, istDate } from '@hub/shared/updates.ts';
import { LEAD_STALE_DAYS, LEAD_STATUS_LABEL, isClientStatus, rupees, type LeadStatus } from '@hub/shared/work.ts';
import {
  closeDealSchema,
  createLeadSchema,
  leadDeveloperSchema,
  leadStatusSchema,
  leadViewSchema,
  objectIdSchema,
  updateLeadSchema,
} from '@hub/shared/schemas.ts';
import type { LeadCounts, LeadDetail, LeadSummary } from '@hub/shared/types.ts';
import { HttpError, forbidden, notFound, parse } from '../../http/errors.ts';
import { Lead, Notification, Task, User, type LeadDoc, type UserDoc } from '../../db/models.ts';
import { requireAuth } from '../../auth/middleware.ts';
import type { Realtime } from '../../realtime/io.ts';
import { personRef, roleOf } from '../updates/shared.ts';

const t = mongoose.trusted;
const CLIENT_STATUSES: LeadStatus[] = ['closed', 'building', 'review', 'delivered'];

async function peopleById(ids: unknown[]): Promise<Map<string, UserDoc>> {
  const uniq = [...new Set(ids.filter(Boolean).map(String))];
  if (!uniq.length) return new Map();
  const users = await User.find({ _id: t({ $in: uniq }) });
  return new Map(users.map((u) => [u.id as string, u]));
}

function openDays(l: Pick<LeadDoc, 'status' | 'openedAt'>, today: string): number | null {
  return l.status === 'talking' ? Math.max(0, daysBetween(istDate(l.openedAt), today)) : null;
}

function toSummary(l: LeadDoc, actor: Actor, people: Map<string, UserDoc>, today: string): LeadSummary {
  const owner = people.get(String(l.ownerId));
  const dev = l.deal?.developerId ? people.get(String(l.deal.developerId)) : undefined;
  const amounts = canSeeDealAmounts(actor);
  return {
    id: l.id as string,
    company: l.company,
    contact: l.contact,
    phone: l.phone,
    status: l.status as LeadStatus,
    nextFollowUp: l.nextFollowUp ?? null,
    openDays: openDays(l, today),
    owner: owner ? personRef(owner) : null,
    deal: l.deal
      ? {
          amount: amounts ? l.deal.amount : null,
          advancePaid: amounts ? l.deal.advancePaid : null,
          deliveryDate: l.deal.deliveryDate,
          developer: dev ? personRef(dev) : null,
        }
      : null,
  };
}

/** Which leads an actor may list at all. Developers: only clients they are building. */
function visibleFilter(actor: Actor): Record<string, unknown> {
  return canManageLeads(actor) ? {} : { 'deal.developerId': new mongoose.Types.ObjectId(actor.id) };
}

function devIdOf(l: LeadDoc): string | null {
  return l.deal?.developerId ? String(l.deal.developerId) : null;
}

export function leadRooms(l: LeadDoc): string[] {
  const rooms = ['founders', 'section:bde'];
  const dev = devIdOf(l);
  if (dev) rooms.push(`user:${dev}`);
  return rooms;
}

export function leadsRoutes(realtime: Realtime): Router {
  const r = Router();
  r.use(requireAuth);

  const changed = (l: LeadDoc, alsoUser?: string | null) => {
    const rooms = leadRooms(l);
    if (alsoUser) rooms.push(`user:${alsoUser}`);
    realtime.notify(rooms, 'lead:changed', { id: l.id as string });
  };

  async function load(req: Request, needManage: boolean): Promise<LeadDoc> {
    const id = parse(objectIdSchema, req.params.id);
    const actor = req.auth!.actor;
    const l = await Lead.findById(id);
    // Same answer for "doesn't exist" and "not yours to see".
    if (!l || !canSeeLead(actor, { developerId: devIdOf(l) })) throw notFound('That lead');
    if (needManage && !canManageLeads(actor)) throw forbidden();
    return l;
  }

  function log(l: LeadDoc, by: UserDoc, text: string, amounts = '') {
    l.history.push({ at: new Date(), byId: by._id, text, amounts });
  }

  async function notifyDeveloper(l: LeadDoc, devId: string, by: UserDoc) {
    if (devId === (by.id as string)) return;
    await Notification.create({
      userId: devId,
      kind: 'client',
      refId: l._id,
      actorId: by._id,
      text: `${by.name} made you the developer for ${l.company}`,
      link: `/leads/${l.id as string}`,
    });
    realtime.notify([`user:${devId}`], 'notification:new', { kind: 'client' });
  }

  async function activeDeveloper(id: string): Promise<UserDoc> {
    const dev = await User.findById(id);
    if (!dev || dev.status !== 'active' || roleOf(dev) !== 'developer') {
      throw new HttpError(400, 'VALIDATION', 'Pick an active developer.', { developerId: 'Pick an active developer.' });
    }
    return dev;
  }

  r.get('/', async (req, res) => {
    const actor = req.auth!.actor;
    const view = parse(leadViewSchema, req.query.view);
    const today = istDate();
    const base = visibleFilter(actor);
    const filters = {
      open: { status: 'talking' },
      followup: { status: t({ $nin: ['lost', 'delivered'] as LeadStatus[] }), nextFollowUp: t({ $ne: null, $lte: today }) },
      clients: { status: t({ $in: CLIENT_STATUSES }) },
      lost: { status: 'lost' },
    } as Record<typeof view, Record<string, unknown>>;
    const staleBefore = new Date(Date.now() - LEAD_STALE_DAYS * 86_400_000);
    const [rows, open, followup, clients, lost, staleRaw] = await Promise.all([
      Lead.find({ ...base, ...filters[view] })
        .sort(view === 'followup' ? { nextFollowUp: 1, openedAt: 1 } : view === 'open' ? { openedAt: 1 } : { updatedAt: -1 })
        .limit(500),
      Lead.countDocuments({ ...base, ...filters.open }),
      Lead.countDocuments({ ...base, ...filters.followup }),
      Lead.countDocuments({ ...base, ...filters.clients }),
      Lead.countDocuments({ ...base, ...filters.lost }),
      // Rough pre-filter; the exact IST-day count is done below.
      Lead.find({ ...base, status: 'talking', openedAt: t({ $lte: new Date(staleBefore.getTime() + 86_400_000) }) }),
    ]);
    const stale = staleRaw.filter((l) => (openDays(l, today) ?? 0) >= LEAD_STALE_DAYS).length;
    const people = await peopleById(rows.flatMap((l) => [l.ownerId, l.deal?.developerId]));
    const counts: LeadCounts = { open, followup, clients, lost, stale };
    res.json({ leads: rows.map((l) => toSummary(l, actor, people, today)), counts });
  });

  r.get('/developers', async (req, res) => {
    if (!canManageLeads(req.auth!.actor)) throw forbidden();
    const devs = await User.find({ role: 'developer', status: 'active' }).sort({ name: 1 });
    res.json({ developers: devs.map(personRef) });
  });

  r.get('/:id', async (req, res) => {
    const actor = req.auth!.actor;
    const l = await load(req, false);
    const people = await peopleById([l.ownerId, l.deal?.developerId, ...l.history.map((h) => h.byId)]);
    // Only tasks this person could open themselves.
    const openTasks = await Task.countDocuments({
      clientId: l._id,
      status: t({ $ne: 'done' }),
      ...(isFounderLevel(actor.role)
        ? {}
        : { $or: [{ section: sectionOf(actor.role) }, { assigneeId: new mongoose.Types.ObjectId(actor.id) }] }),
    });
    const detail: LeadDetail = {
      ...toSummary(l, actor, people, istDate()),
      email: l.email,
      // Free text can hold a budget, and developers never see amounts.
      note: canSeeDealAmounts(actor) ? l.note : '',
      openTasks,
      canEdit: canManageLeads(actor),
      history: [...l.history]
        .reverse()
        .map((h) => ({
          at: (h.at ?? l.createdAt).toISOString(),
          by: people.get(String(h.byId))?.name ?? 'Someone',
          // Amounts live in their own field and are added only for people who may see them.
          text: canSeeDealAmounts(actor) && h.amounts ? `${h.text ?? ''} (${h.amounts})` : (h.text ?? ''),
        })),
    };
    res.json({ lead: detail });
  });

  r.post('/', async (req, res) => {
    const actor = req.auth!.actor;
    if (!canManageLeads(actor)) throw forbidden();
    const input = parse(createLeadSchema, req.body);
    const me = req.auth!.user;
    const l = new Lead({ ...input, ownerId: me._id, status: 'talking', openedAt: new Date() });
    log(l, me, 'added the lead');
    await l.save();
    changed(l);
    res.status(201).json({ lead: toSummary(l, actor, await peopleById([me._id]), istDate()) });
  });

  r.patch('/:id', async (req, res) => {
    const l = await load(req, true);
    const input = parse(updateLeadSchema, req.body);
    // Follow-ups are for leads; a closed client has none.
    if (l.deal) delete input.nextFollowUp;
    Object.assign(l, input);
    await l.save();
    changed(l);
    res.json({ ok: true });
  });

  r.post('/:id/close', async (req, res) => {
    const l = await load(req, true);
    if (l.status !== 'talking') {
      throw new HttpError(409, 'NOT_OPEN', 'Only an open lead (Talking) can be closed as a deal.');
    }
    const input = parse(closeDealSchema, req.body);
    const dev = await activeDeveloper(input.developerId);
    const me = req.auth!.user;
    l.status = 'closed';
    l.closedAt = new Date();
    l.nextFollowUp = null;
    l.deal = { amount: input.amount, advancePaid: input.advancePaid, deliveryDate: input.deliveryDate, developerId: dev._id };
    log(l, me, 'closed the deal', `${rupees(input.amount)}, ${rupees(input.advancePaid)} advance`);
    await l.save();
    await notifyDeveloper(l, dev.id as string, me);
    changed(l);
    res.json({ ok: true });
  });

  r.post('/:id/status', async (req, res) => {
    const l = await load(req, true);
    const { status } = parse(leadStatusSchema, req.body);
    if (status === l.status) return void res.json({ ok: true });
    // Client stages need a closed deal; going back to Talking only makes sense before one exists.
    if (isClientStatus(status) && !l.deal) {
      throw new HttpError(409, 'NO_DEAL', 'Close the deal first (amount, advance, delivery, developer).');
    }
    if (status === 'talking' && l.deal) {
      throw new HttpError(409, 'HAS_DEAL', 'This lead already has a closed deal.');
    }
    const me = req.auth!.user;
    if (status === 'talking') {
      l.openedAt = new Date();
      l.nextFollowUp = null; // reopened: set a fresh follow-up rather than showing an old one as overdue
    }
    l.status = status;
    log(l, me, status === 'lost' ? 'marked it as lost' : `moved it to ${LEAD_STATUS_LABEL[status]}`);
    await l.save();
    changed(l);
    res.json({ ok: true });
  });

  r.post('/:id/developer', async (req, res) => {
    const l = await load(req, true);
    if (!l.deal) throw new HttpError(409, 'NO_DEAL', 'Close the deal first.');
    const dev = await activeDeveloper(parse(leadDeveloperSchema, req.body).developerId);
    const before = devIdOf(l);
    if (before === (dev.id as string)) return void res.json({ ok: true });
    const me = req.auth!.user;
    l.deal.developerId = dev._id;
    log(l, me, `made ${dev.name} the developer`);
    await l.save();
    await notifyDeveloper(l, dev.id as string, me);
    changed(l, before); // the previous developer loses access: tell their browser to refetch
    res.json({ ok: true });
  });

  return r;
}

