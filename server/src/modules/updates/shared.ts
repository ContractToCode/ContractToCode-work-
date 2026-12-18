import mongoose, { type Types } from 'mongoose';
import { isRoleId, sectionOf, SECTION_IDS, type RoleId } from '@hub/shared/roles.ts';
import { istDayEnd } from '@hub/shared/updates.ts';
import type { PersonRef, Reply, UpdateEntry } from '@hub/shared/types.ts';
import { UpdateReply, User, type DailyUpdateDoc, type UserDoc } from '../../db/models.ts';

export const roleOf = (u: Pick<UserDoc, 'role'>): RoleId => (isRoleId(u.role) ? u.role : 'developer');

export function personRef(u: UserDoc): PersonRef {
  const role = roleOf(u);
  return { id: u.id as string, name: u.name, role, section: sectionOf(role) };
}

const sectionRank = (u: UserDoc) => SECTION_IDS.indexOf(sectionOf(roleOf(u)));

/**
 * Everyone expected to post on `date`: not deactivated, and already added by the end of that day.
 * Sorted by section (Founders, BDE, Developers), then name.
 */
export async function peopleOn(date: string): Promise<UserDoc[]> {
  const users = await User.find({ status: 'active', createdAt: mongoose.trusted({ $lte: istDayEnd(date) }) });
  return users.sort((a, b) => sectionRank(a) - sectionRank(b) || a.name.localeCompare(b.name));
}

export const hasBlocker = (u: Pick<DailyUpdateDoc, 'blockers'>) => u.blockers.trim().length > 0;

export const metricsOf = (u: Pick<DailyUpdateDoc, 'metrics'>): Record<string, number> =>
  (u.metrics ?? {}) as Record<string, number>;

/** Replies for several updates at once, grouped by update id, with authors resolved. */
export async function repliesFor(updateIds: Types.ObjectId[]): Promise<Map<string, Reply[]>> {
  const out = new Map<string, Reply[]>();
  if (!updateIds.length) return out;
  const replies = await UpdateReply.find({ updateId: mongoose.trusted({ $in: updateIds }) }).sort({ createdAt: 1 });
  const authors = await User.find({
    _id: mongoose.trusted({ $in: [...new Set(replies.map((r) => String(r.authorId)))] }),
  });
  const byId = new Map(authors.map((a) => [a.id as string, a]));
  for (const r of replies) {
    const author = byId.get(String(r.authorId));
    if (!author) continue;
    const list = out.get(String(r.updateId)) ?? [];
    list.push({ id: r.id as string, author: personRef(author), text: r.text, createdAt: r.createdAt.toISOString() });
    out.set(String(r.updateId), list);
  }
  return out;
}

export function toEntry(u: DailyUpdateDoc, person: PersonRef, replies: Reply[]): UpdateEntry {
  return {
    id: u.id as string,
    person,
    postedAt: (u.postedAt ?? u.updatedAt).toISOString(),
    done: u.done,
    next: u.next,
    blockers: u.blockers,
    metrics: metricsOf(u),
    replies,
  };
}
