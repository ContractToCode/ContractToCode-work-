import { canManageAccount, isRoleId, sectionOf, type Actor } from '@hub/shared/roles.ts';
import type { Me, Person } from '@hub/shared/types.ts';
import type { SessionDoc, UserDoc } from '../../db/models.ts';

export function toPerson(user: UserDoc, viewer: Actor): Person {
  const role = isRoleId(user.role) ? user.role : 'developer';
  const createdAt = (user as unknown as { createdAt?: Date }).createdAt ?? new Date(0);
  return {
    id: user.id as string,
    name: user.name,
    email: user.email,
    role,
    section: sectionOf(role),
    status: user.status === 'deactivated' ? 'deactivated' : user.mustChangePassword ? 'invited' : 'active',
    pendingFirstLogin: user.mustChangePassword,
    tempPasswordExpiresAt:
      user.mustChangePassword && user.tempPasswordExpiresAt ? user.tempPasswordExpiresAt.toISOString() : null,
    lastSeenAt: user.lastSeenAt ? user.lastSeenAt.toISOString() : null,
    createdAt: createdAt.toISOString(),
    canManage: viewer.id !== user.id && canManageAccount(viewer, role),
  };
}

export function toMe(user: UserDoc, session: SessionDoc): Me {
  const role = isRoleId(user.role) ? user.role : 'developer';
  return {
    id: user.id as string,
    name: user.name,
    email: user.email,
    role,
    section: sectionOf(role),
    mustChangePassword: user.mustChangePassword,
    csrfToken: session.csrfToken,
  };
}
