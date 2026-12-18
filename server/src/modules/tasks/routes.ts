import { Router, type Request } from 'express';
import mongoose from 'mongoose';
import {
  canAssignTaskTo,
  canDeleteTask,
  canManageLeads,
  canSeeLead,
  canSeeTask,
  isFounderLevel,
  sectionOf,
  type Actor,
  type SectionId,
} from '@hub/shared/roles.ts';
import { createTaskSchema, moveTaskSchema, objectIdSchema, taskFilterSchema, updateTaskSchema } from '@hub/shared/schemas.ts';
import type { TaskItem } from '@hub/shared/types.ts';
import type { TaskPriority, TaskStatus } from '@hub/shared/work.ts';
import { HttpError, forbidden, notFound, parse } from '../../http/errors.ts';
import { Lead, Notification, Task, User, type LeadDoc, type TaskDoc, type UserDoc } from '../../db/models.ts';
import { requireAuth } from '../../auth/middleware.ts';
import type { Realtime } from '../../realtime/io.ts';
import { personRef, roleOf } from '../updates/shared.ts';

const t = mongoose.trusted;
/** Done tasks stay on the board this long, then drop off (they're kept in the database). */
const DONE_VISIBLE_DAYS = 14;
const ORDER_GAP = 1024;

const leadDev = (l: Pick<LeadDoc, 'deal'>) => (l.deal?.developerId ? String(l.deal.developerId) : null);

/** Tasks the actor may see: own section's, anything assigned to them; founders everything. */
function visibleFilter(actor: Actor): Record<string, unknown> {
  if (isFounderLevel(actor.role)) return {};
  return { $or: [{ section: sectionOf(actor.role) }, { assigneeId: new mongoose.Types.ObjectId(actor.id) }] };
}

const taskActor = (task: TaskDoc) => ({
  section: task.section as SectionId,
  assigneeId: String(task.assigneeId),
  createdBy: String(task.createdBy),
});

async function serialize(tasks: TaskDoc[], actor: Actor): Promise<TaskItem[]> {
  const userIds = [...new Set(tasks.map((x) => String(x.assigneeId)))];
  const clientIds = [...new Set(tasks.filter((x) => x.clientId).map((x) => String(x.clientId)))];
  const [users, clients] = await Promise.all([
    userIds.length ? User.find({ _id: t({ $in: userIds }) }) : [],
    clientIds.length ? Lead.find({ _id: t({ $in: clientIds }) }, { company: 1, deal: 1 }) : [],
  ]);
  const people = new Map(users.map((u) => [u.id as string, u]));
  const leads = new Map(clients.map((l) => [l.id as string, l]));
  const out: TaskItem[] = [];
  for (const x of tasks) {
    const who = people.get(String(x.assigneeId));
    if (!who) continue;
    const lead = x.clientId ? leads.get(String(x.clientId)) : undefined;
    out.push({
      id: x.id as string,
      title: x.title,
      notes: x.notes,
      section: x.section as SectionId,
      status: x.status as TaskStatus,
      priority: x.priority as TaskPriority,
      dueDate: x.dueDate ?? null,
      blocked: x.blocked,
      order: x.order,
      assignee: personRef(who),
      // A client name is shown only to people allowed to see that client.
      client: lead && canSeeLead(actor, { developerId: leadDev(lead) }) ? { id: lead.id as string, company: lead.company } : null,
      createdBy: String(x.createdBy),
      canDelete: canDeleteTask(actor, taskActor(x)),
    });
  }
  return out;
}

export function tasksRoutes(realtime: Realtime): Router {
  const r = Router();
  r.use(requireAuth);

  const changed = (sections: string[], userIds: string[]) => {
    const rooms = new Set(['founders', ...sections.map((s) => `section:${s}`), ...userIds.map((u) => `user:${u}`)]);
    realtime.notify([...rooms], 'task:changed', {});
  };
  const changedFor = (task: TaskDoc, before?: { section: string; assigneeId: string }) =>
    changed(
      [task.section, ...(before ? [before.section] : [])],
      [String(task.assigneeId), ...(before ? [before.assigneeId] : [])],
    );

  async function load(req: Request): Promise<TaskDoc> {
    const id = parse(objectIdSchema, req.params.id);
    const task = await Task.findById(id);
    if (!task || !canSeeTask(req.auth!.actor, taskActor(task))) throw notFound('That task');
    return task;
  }

  async function checkAssignee(actor: Actor, id: string): Promise<UserDoc> {
    const who = await User.findById(id);
    if (!who || who.status !== 'active' || !canAssignTaskTo(actor, roleOf(who))) {
      throw new HttpError(400, 'VALIDATION', 'Pick someone you can assign work to.', {
        assigneeId: 'Pick someone you can assign work to.',
      });
    }
    return who;
  }

  async function checkClient(actor: Actor, id: string | null): Promise<void> {
    if (!id) return;
    const lead = await Lead.findById(id, { deal: 1 });
    if (!lead || !canSeeLead(actor, { developerId: leadDev(lead) })) {
      throw new HttpError(400, 'VALIDATION', 'Pick a client you can see.', { clientId: 'Pick a client you can see.' });
    }
  }

  async function notifyAssigned(task: TaskDoc, by: UserDoc) {
    const to = String(task.assigneeId);
    if (to === (by.id as string)) return;
    await Notification.create({
      userId: to,
      kind: 'task',
      refId: task._id,
      actorId: by._id,
      text: `${by.name} gave you a task: ${task.title}`,
      link: `/tasks?task=${task.id as string}`,
    });
    realtime.notify([`user:${to}`], 'notification:new', { kind: 'task' });
  }

  // Order is shared by everyone's tasks in a column, so a drag on the mixed "All" board means the same thing
  // on every filtered view.
  async function endOfColumn(status: string): Promise<number> {
    const last = await Task.findOne({ status: status as TaskStatus }).sort({ order: -1 });
    return (last?.order ?? 0) + ORDER_GAP;
  }

  r.get('/', async (req, res) => {
    const actor = req.auth!.actor;
    const f = parse(taskFilterSchema, req.query);
    const doneSince = new Date(Date.now() - DONE_VISIBLE_DAYS * 86_400_000);
    const and: Record<string, unknown>[] = [
      visibleFilter(actor),
      { $or: [{ status: t({ $ne: 'done' }) }, { doneAt: t({ $gte: doneSince }) }] },
    ];
    if (f.section) and.push({ section: f.section });
    if (f.mine) and.push({ assigneeId: new mongoose.Types.ObjectId(actor.id) });
    const tasks = await Task.find({ $and: and }).sort({ order: 1 }).limit(1000);
    res.json({ tasks: await serialize(tasks, actor) });
  });

  /** People and clients the actor may pick in the task form. */
  r.get('/options', async (req, res) => {
    const actor = req.auth!.actor;
    const users = await User.find({ status: 'active' }).sort({ name: 1 });
    const assignees = users.filter((u) => canAssignTaskTo(actor, roleOf(u))).map(personRef);
    const leads = await Lead.find(
      canManageLeads(actor)
        ? { status: t({ $ne: 'lost' }) }
        : { 'deal.developerId': new mongoose.Types.ObjectId(actor.id) },
      { company: 1 },
    )
      .sort({ company: 1 })
      .limit(500);
    res.json({ assignees, clients: leads.map((l) => ({ id: l.id as string, company: l.company })) });
  });

  r.post('/', async (req, res) => {
    const actor = req.auth!.actor;
    const input = parse(createTaskSchema, req.body);
    const who = await checkAssignee(actor, input.assigneeId);
    await checkClient(actor, input.clientId);
    const section = sectionOf(roleOf(who));
    const me = req.auth!.user;
    const task = await Task.create({
      ...input,
      section,
      order: await endOfColumn(input.status),
      doneAt: input.status === 'done' ? new Date() : null,
      createdBy: me._id,
    });
    await notifyAssigned(task, me);
    changedFor(task);
    res.status(201).json({ task: (await serialize([task], actor))[0] });
  });

  r.patch('/:id', async (req, res) => {
    const actor = req.auth!.actor;
    const task = await load(req);
    const input = parse(updateTaskSchema, req.body);
    const before = { section: task.section, assigneeId: String(task.assigneeId) };
    const me = req.auth!.user;
    let reassigned = false;
    if (input.assigneeId && input.assigneeId !== before.assigneeId) {
      const who = await checkAssignee(actor, input.assigneeId);
      task.assigneeId = who._id;
      task.section = sectionOf(roleOf(who));
      reassigned = true;
    }
    // A client this person can't see stays linked: they never saw it, so they can't have meant to remove it.
    const current = task.clientId ? await Lead.findById(task.clientId, { deal: 1 }) : null;
    const clientHidden = current !== null && !canSeeLead(actor, { developerId: leadDev(current) });
    if (!clientHidden && input.clientId !== undefined && String(input.clientId) !== String(task.clientId)) {
      await checkClient(actor, input.clientId);
      task.clientId = input.clientId ? new mongoose.Types.ObjectId(input.clientId) : null;
    }
    const { assigneeId: _a, clientId: _c, ...rest } = input;
    Object.assign(task, rest);
    await task.save();
    if (reassigned) await notifyAssigned(task, me);
    changedFor(task, before);
    res.json({ task: (await serialize([task], actor))[0] });
  });

  // Drag and drop: new column, placed between two neighbours (ids from the same column). A neighbour the mover
  // can't see is never revealed: only its order number is used, and only to place this task.
  r.post('/:id/move', async (req, res) => {
    const actor = req.auth!.actor;
    const task = await load(req);
    const { status, beforeId, afterId } = parse(moveTaskSchema, req.body);
    const neighbour = async (id: string | null) => {
      if (!id) return null;
      const n = await Task.findById(id);
      // A task the mover can't see is ignored, so /move can't be used to probe hidden tasks.
      return n && n.status === status && n.id !== task.id && canSeeTask(actor, taskActor(n)) ? n : null;
    };
    const [prev, next] = await Promise.all([neighbour(beforeId), neighbour(afterId)]);
    let order: number;
    if (prev && next) order = (prev.order + next.order) / 2;
    else if (prev) order = prev.order + ORDER_GAP;
    else if (next) order = next.order - ORDER_GAP;
    else order = await endOfColumn(status);
    if (prev && next && Math.abs(next.order - prev.order) < 1e-6) {
      // Gaps worn out by many drags between the same two tasks: respace the column, then retry the midpoint.
      const column = await Task.find({ status }).sort({ order: 1 });
      await Task.bulkWrite(
        column.map((c, i) => ({ updateOne: { filter: { _id: c._id }, update: { $set: { order: (i + 1) * ORDER_GAP } } } })),
      );
      const p = column.findIndex((c) => c.id === prev.id);
      order = (p + 1) * ORDER_GAP + ORDER_GAP / 2;
    }
    if (status !== task.status) task.doneAt = status === 'done' ? new Date() : null;
    task.status = status;
    task.order = order;
    await task.save();
    changedFor(task);
    res.json({ task: (await serialize([task], actor))[0] });
  });

  r.delete('/:id', async (req, res) => {
    const task = await load(req);
    if (!canDeleteTask(req.auth!.actor, taskActor(task))) throw forbidden();
    await task.deleteOne();
    changedFor(task);
    res.json({ ok: true });
  });

  return r;
}
