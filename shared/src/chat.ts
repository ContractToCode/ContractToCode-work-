import type { SectionId } from './roles.ts';

/** Messages per page of history (older pages load on demand). */
export const CHAT_PAGE = 50;
export const MESSAGE_MAX = 4000;

export type ChannelKind = 'company' | 'section' | 'dm';

/** Channel names as in the screens: #all-hands, #founders, #bde, #developers. */
export function channelName(kind: 'company' | 'section', section: SectionId | null): string {
  return kind === 'company' ? 'all-hands' : (section ?? 'section');
}

/** Order in the channel list, as in screen 6: #developers, #bde, #founders, #all-hands. */
export const CHANNEL_ORDER: Record<string, number> = { developers: 0, bde: 1, founders: 2, company: 3 };
