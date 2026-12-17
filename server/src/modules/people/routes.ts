import { Router, type Request } from 'express';
import mongoose from 'mongoose';
import { assignableRoles, canManageAccount, isRoleId, type RoleId } from '@hub/shared/roles.ts';
import { createPersonSchema, objectIdSchema, updatePersonSchema } from '@hub/shared/schemas.ts';
import type { TempPasswordResult } from '@hub/shared/types.ts';
import { HttpError, forbidden, notFound, parse } from '../../http/errors.ts';
import { User, audit, type UserDoc } from '../../db/models.ts';
import { hashPassword, tempPassword } from '../../auth/crypto.ts';
import { revokeAllSessions } from '../../auth/sessions.ts';
import { requireAuth, requirePeopleManager } from '../../auth/middleware.ts';
import type { Realtime } from '../../realtime/io.ts';
import { toPerson } from './serialize.ts';

const TEMP_TTL_MS = 48 * 60 * 60 * 1000;

async function loadTarget(req: Request): Promise<UserDoc> {
  const id = parse(objectIdSchema, req.params.id);
  const user = await User.findById(id);
  if (!user) throw notFound('That person');
  return user;
}

function roleOf(user: UserDoc): RoleId {
  return isRoleId(user.role) ? user.role : 'developer';
}

/** The actor may manage this account, and it isn't their own. */
function assertCanManage(req: Request, target: UserDoc, newRole?: RoleId): void {
  const actor = req.auth!.actor;
  if (target.id === actor.id) {
    throw new HttpError(403, 'SELF', 'You can’t change your own role or access here. Ask another founder.');
  }
  if (!canManageAccount(actor, roleOf(target), newRole)) throw forbidden();
}

/** Never leave the company without an active Founder. */
async function assertNotLastFounder(target: UserDoc): Promise<void> {
  if (target.role !== 'founder' || target.status !== 'active') return;
  const others = await User.countDocuments({
    role: 'founder',
    status: 'active',
    _id: mongoose.trusted({ $ne: target._id }),
  });
  if (others === 0)
    throw new HttpError(409, 'LAST_FOUNDER', 'There must always be at least one active Founder.');
}

/**
 * Second check after the write, for two Founders acting on each other at the same moment:
 * if no active Founder is left, undo this change and refuse.
 */
async function keepAFounder(target: UserDoc, undo: () => void): Promise<void> {
  if ((await User.countDocuments({ role: 'founder', status: 'active' })) > 0) return;
  undo();
  await target.save();
  throw new HttpError(409, 'LAST_FOUNDER', 'There must always be at least one active Founder.');
}

async function issueTempPassword(user: UserDoc): Promise<{ plain: string; expiresAt: Date }> {
  const plain = tempPassword();
  const expiresAt = new Date(Date.now() + TEMP_TTL_MS);
  user.passwordHash = await hashPassword(plain);
  user.mustChangePassword = true;
  user.tempPasswordExpiresAt = expiresAt;
  user.failedLogins = 0;
  user.lockedUntil = null;
  return { plain, expiresAt };
}

export function peopleRoutes(realtime: Realtime): Router {
  const r = Router();
  r.use(requireAuth, requirePeopleManager);

  r.get('/', async (req, res) => {
    const users = await User.find().sort({ status: 1, name: 1 }).limit(500);
    res.json({
      people: users.map((u) => toPerson(u, req.auth!.actor)),
      assignableRoles: assignableRoles(req.auth!.actor),
    });
  });

  r.post('/', async (req, res) => {
    const input = parse(createPersonSchema, req.body);
    const role = input.role as RoleId;
    if (!canManageAccount(req.auth!.actor, role, role)) throw forbidden();
    if (await User.exists({ email: input.email })) {
      throw new HttpError(409, 'EMAIL_TAKEN', 'Someone already uses that email.', {
        email: 'Someone already uses that email.',
      });
    }
    const user = new User({
      name: input.name,
      email: input.email,
      role,
      passwordHash: 'pending',
      createdBy: req.auth!.user._id,
    });
    const { plain, expiresAt } = await issueTempPassword(user);
    try {
      await user.save();
    } catch (err) {
      if ((err as { code?: number }).code === 11000) {
        throw new HttpError(409, 'EMAIL_TAKEN', 'Someone already uses that email.', {
          email: 'Someone already uses that email.',
        });
      }
      throw err;
    }
    await audit(req.auth!.user._id, 'people.created', user._id, { role });
    const body: TempPasswordResult = {
      person: toPerson(user, req.auth!.actor),
      tempPassword: plain,
      expiresAt: expiresAt.toISOString(),
    };
    res.status(201).json(body);
  });

  r.patch('/:id', async (req, res) => {
    const target = await loadTarget(req);
    const input = parse(updatePersonSchema, req.body);
    const newRole = input.role as RoleId | undefined;
    assertCanManage(req, target, newRole);
    const fromRole = target.role;
    const roleChanged = newRole !== undefined && newRole !== fromRole;
    if (roleChanged && newRole !== 'founder') await assertNotLastFounder(target);
    if (input.name !== undefined) target.name = input.name;
    if (roleChanged) target.role = newRole;
    await target.save();
    if (roleChanged && fromRole === 'founder') await keepAFounder(target, () => (target.role = fromRole));
    await audit(req.auth!.user._id, 'people.updated', target._id, {
      name: input.name,
      ...(roleChanged ? { fromRole, role: newRole } : {}),
    });
    if (roleChanged) realtime.refreshUser(target.id as string);
    res.json({ person: toPerson(target, req.auth!.actor) });
  });

  r.post('/:id/reset-password', async (req, res) => {
    const target = await loadTarget(req);
    assertCanManage(req, target);
    if (target.status !== 'active') throw new HttpError(409, 'DEACTIVATED', 'Reactivate this person first.');
    const { plain, expiresAt } = await issueTempPassword(target);
    await revokeAllSessions(target); // saves
    realtime.revokeUser(target.id as string);
    await audit(req.auth!.user._id, 'people.password_reset', target._id);
    const body: TempPasswordResult = {
      person: toPerson(target, req.auth!.actor),
      tempPassword: plain,
      expiresAt: expiresAt.toISOString(),
    };
    res.json(body);
  });

  r.post('/:id/deactivate', async (req, res) => {
    const target = await loadTarget(req);
    assertCanManage(req, target);
    await assertNotLastFounder(target);
    target.status = 'deactivated';
    await target.save();
    if (target.role === 'founder') await keepAFounder(target, () => (target.status = 'active'));
    await revokeAllSessions(target); // saves; ends every session
    realtime.revokeUser(target.id as string); // drops sockets (and later, calls) immediately
    await audit(req.auth!.user._id, 'people.deactivated', target._id);
    res.json({ person: toPerson(target, req.auth!.actor) });
  });

  r.post('/:id/reactivate', async (req, res) => {
    const target = await loadTarget(req);
    assertCanManage(req, target);
    if (target.status === 'active') return void res.json({ person: toPerson(target, req.auth!.actor) });
    // Coming back always starts with a fresh temporary password.
    const { plain, expiresAt } = await issueTempPassword(target);
    target.status = 'active';
    await target.save();
    await audit(req.auth!.user._id, 'people.reactivated', target._id);
    const body: TempPasswordResult = {
      person: toPerson(target, req.auth!.actor),
      tempPassword: plain,
      expiresAt: expiresAt.toISOString(),
    };
    res.json(body);
  });

  return r;
}
