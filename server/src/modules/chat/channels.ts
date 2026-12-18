import type { SectionId } from '@hub/shared/roles.ts';
import type { ChannelDoc } from '../../db/models.ts';

/** A channel in the shape the permission policy (shared/roles.ts) expects. */
export const chanActor = (c: ChannelDoc) => ({
  kind: c.kind as 'company' | 'section' | 'dm',
  section: (c.section ?? null) as SectionId | null,
  memberIds: c.memberIds.map(String),
});

/** Sockets that may hear about a channel: the same people who may read it. Payloads carry ids only. */
export function channelRooms(c: ChannelDoc): string[] {
  if (c.kind === 'company') return ['everyone'];
  if (c.kind === 'section') return c.section === 'founders' ? ['founders'] : ['founders', `section:${c.section}`];
  return c.memberIds.map((id) => `user:${String(id)}`);
}
