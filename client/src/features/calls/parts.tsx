import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import type { Track } from 'livekit-client';
import type { SectionId } from '@hub/shared/roles.ts';
import type { ActiveCall, ChannelSummary } from '@hub/shared/types.ts';
import { initials } from '../../lib/format.ts';
import { joinCall, useCall, type CallChannel } from './store.ts';

export const callTitle = (c: Pick<CallChannel, 'kind' | 'name'>) => (c.kind === 'dm' ? c.name : `#${c.name}`);
/** "in #developers", or "with Priya Nair" for a direct call. */
export const callPlace = (c: Pick<CallChannel, 'kind' | 'name'>) =>
  c.kind === 'dm' ? `with ${c.name}` : `in #${c.name}`;

export const toCallChannel = (c: ChannelSummary | ActiveCall): CallChannel => ({
  id: 'channelId' in c ? c.channelId : c.id,
  kind: c.kind,
  section: c.section,
  name: c.name,
});

type Tone = SectionId | 'company';
export const callTone = (c: Pick<CallChannel, 'section'>): Tone => c.section ?? 'company';

/** Joins and opens the call screen; "Back to Hub" returns to where you were. */
export function useOpenCall() {
  const navigate = useNavigate();
  const { pathname, search, state } = useLocation();
  // From a call's own page there's nothing to go "back" to: keep the page before it, or use the chat.
  const here = pathname.startsWith('/call/') ? state : { from: pathname + search };
  return (c: CallChannel) => {
    void joinCall(c);
    void navigate(`/call/${c.id}`, { state: here });
  };
}

/** "18:24" since the call started (or "1:02:03"). */
export function CallTimer({ since }: { since: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);
  const s = Math.max(0, Math.floor((now - since) / 1000));
  const two = (n: number) => String(n).padStart(2, '0');
  const h = Math.floor(s / 3600);
  return (
    <span className="tabular">
      {h ? `${h}:` : ''}
      {two(Math.floor(s / 60) % 60)}:{two(s % 60)}
    </span>
  );
}

/** Plays a camera or screen. Hidden from screen readers: the text on the tile says who it is. */
export function Video({
  track,
  mirror = false,
  fit = 'cover',
}: {
  track: Track;
  mirror?: boolean;
  fit?: 'cover' | 'contain';
}) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    track.attach(el);
    return () => void track.detach(el);
  }, [track]);
  return (
    <video
      ref={ref}
      aria-hidden="true"
      tabIndex={-1}
      muted
      playsInline
      className={[
        'absolute inset-0 size-full',
        fit === 'cover' ? 'object-cover' : 'object-contain',
        mirror ? '-scale-x-100' : '',
      ].join(' ')}
    />
  );
}

const ring: Record<SectionId, string> = {
  founders: 'ring-founders bg-founders-tint text-on-founders-tint',
  bde: 'ring-bde bg-bde-tint text-on-bde-tint',
  developers: 'ring-developers bg-developers-tint text-on-developers-tint',
};
/** The larger initials circle on call tiles (screen 12). */
export function TileAvatar({
  name,
  section,
  small = false,
}: {
  name: string;
  section: SectionId;
  small?: boolean;
}) {
  return (
    <span
      aria-hidden="true"
      className={[
        'inline-flex items-center justify-center rounded-full text-label-lg ring-2 ring-inset select-none',
        small ? 'size-10' : 'size-13 lg:size-16 lg:text-title-md',
        ring[section],
      ].join(' ')}
    >
      {initials(name)}
    </span>
  );
}

/** "Rohan K." */
export function shortName(name: string): string {
  const [first = '', ...rest] = name.trim().split(/\s+/);
  const last = rest.at(-1);
  return last ? `${first} ${last[0]}.` : first;
}

export const useInCall = (channelId: string | undefined) =>
  useCall((s) => s.status !== 'idle' && s.channel?.id === channelId);
