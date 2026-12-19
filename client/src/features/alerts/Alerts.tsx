import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { AnimatePresence, m } from 'motion/react';
import type { SectionId } from '@hub/shared/roles.ts';
import type { ActiveCall, Me } from '@hub/shared/types.ts';
import { IconButton } from '../../components/Button.tsx';
import { Icon } from '../../components/Icon.tsx';
import { Avatar } from '../../components/Identity.tsx';
import { api } from '../../lib/api.ts';
import { initials } from '../../lib/format.ts';
import { prepareSounds } from '../../lib/sound.ts';
import { useActiveCalls } from '../calls/api.ts';
import { toCallChannel, useOpenCall } from '../calls/parts.tsx';
import { useCall } from '../calls/store.ts';
import { useChannels } from '../chat/api.ts';
import {
  callerOf,
  closeToast,
  handledCall,
  onCalls,
  onChannels,
  onPage,
  resetAlerts,
  silence,
  startAlerts,
  useAlerts,
  type Toast,
} from './store.ts';

const enter = { duration: 0.22, ease: [0.2, 0, 0, 1] as const };

/** Incoming calls, message pop-ups and their sounds, on every page while you're signed in. */
export function Alerts({ me }: { me: Me }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const calls = useActiveCalls().data?.calls;
  const channels = useChannels().data?.channels;
  const busy = useCall((s) => s.status !== 'idle');
  const ringing = useAlerts((s) => s.ringing);
  const toasts = useAlerts((s) => s.toasts);

  useEffect(() => startAlerts((path) => void navigate(path)), [navigate]);
  useEffect(() => {
    const stopPreparing = prepareSounds();
    return () => {
      stopPreparing();
      resetAlerts();
    };
  }, []);
  useEffect(() => onPage(pathname), [pathname]);
  useEffect(() => {
    if (calls) onCalls(calls, me, busy);
  }, [calls, me, busy, pathname]);
  useEffect(() => {
    if (channels) onChannels(channels, me, busy);
  }, [channels, me, busy]);

  return (
    <>
      <div className="pointer-events-none fixed inset-0 z-50 flex lg:bottom-auto lg:justify-center lg:pt-gutter-lg">
        <AnimatePresence>
          {ringing ? (
            <IncomingCall key={ringing.channelId + ringing.startedAt} call={ringing} busy={busy} />
          ) : null}
        </AnimatePresence>
      </div>
      <section
        aria-label="New messages and missed calls"
        className={[
          'pointer-events-none fixed inset-x-3 top-3 z-40 lg:inset-x-auto lg:right-gutter-xl lg:w-96',
          pathname.startsWith('/chat') ? 'lg:top-36' : 'lg:top-20', // below the conversation's own call button
        ].join(' ')}
      >
        <ul aria-live="polite" className="flex flex-col gap-2">
          <AnimatePresence initial={false}>
            {toasts.map((t) => (
              <m.li
                key={t.id}
                initial={{ opacity: 0, y: -12 }}
                animate={{ opacity: 1, y: 0, transition: enter }}
                exit={{ opacity: 0, transition: { duration: 0.15 } }}
                className="pointer-events-auto"
              >
                <ToastCard t={t} />
              </m.li>
            ))}
          </AnimatePresence>
        </ul>
      </section>
    </>
  );
}

// Phone: the whole screen takes the section's colour. Desktop: a dark card, with the colour around the face.
const neutral = {
  screen: 'bg-founders text-on-founders',
  ring: 'border-on-founders lg:border-outline',
  face: 'bg-founders-tint text-on-founders-tint ring-outline',
};
const tones: Record<SectionId | 'company', typeof neutral> = {
  founders: neutral,
  company: neutral,
  bde: {
    screen: 'bg-bde text-on-bde',
    ring: 'border-on-bde lg:border-bde',
    face: 'bg-bde-tint text-on-bde-tint ring-on-bde lg:ring-bde',
  },
  developers: {
    screen: 'bg-developers text-on-developers',
    ring: 'border-on-developers lg:border-developers',
    face: 'bg-developers-tint text-on-developers-tint ring-on-developers lg:ring-developers',
  },
};

const typing = () =>
  document.activeElement?.matches('input, textarea, select, [contenteditable="true"]') ?? false;

const bigButton =
  'inline-flex min-h-14 items-center justify-center gap-2 rounded-base text-title-md transition-colors duration-100';

/** A whole screen on phones, a large card at the top on computers. */
function IncomingCall({ call, busy }: { call: ActiveCall; busy: boolean }) {
  const open = useOpenCall();
  const silenced = useAlerts((s) => s.silenced);
  const card = useRef<HTMLDivElement>(null);
  const caller = callerOf(call);
  const direct = call.kind === 'dm';
  const others = call.people.length - 1;
  const section = direct ? caller.section : (call.section ?? 'company');
  const tone = tones[section];

  // Keyboard users start here, unless they're in the middle of typing (a space would answer the phone).
  useEffect(() => {
    if (typing()) return;
    const before = document.activeElement as HTMLElement | null;
    const el = card.current;
    el?.focus({ preventScroll: true });
    return () => {
      if (el?.contains(document.activeElement)) before?.focus({ preventScroll: true });
    };
  }, []);

  const answer = () => {
    handledCall(call);
    open(toCallChannel(call));
  };
  const decline = () => {
    handledCall(call);
    // Stops it on your other devices too, and tells the caller. If it fails, it simply stops ringing by itself.
    void api(`/calls/${call.channelId}/decline`, { method: 'POST' }).catch(() => undefined);
  };

  return (
    <m.div
      ref={card}
      role="alertdialog"
      aria-labelledby="ring-who"
      aria-describedby="ring-what"
      tabIndex={-1}
      onKeyDown={(e) => e.key === 'Escape' && decline()}
      initial={{ opacity: 0, y: -24 }}
      animate={{ opacity: 1, y: 0, transition: enter }}
      exit={{ opacity: 0, y: -12, transition: { duration: 0.15 } }}
      className={[
        'pointer-events-auto flex w-full flex-col items-center justify-between overflow-hidden px-gutter-lg pt-section outline-none',
        'pb-[max(var(--spacing-section),env(safe-area-inset-bottom))]',
        'lg:w-[30rem] lg:gap-gutter-lg lg:rounded-lg lg:border lg:border-on-surface-variant lg:bg-founders lg:p-gutter-xl lg:text-on-founders lg:shadow-2xl',
        tone.screen,
        section === 'bde' ? 'ring-call-bde' : 'on-dark',
      ].join(' ')}
    >
      <p className="flex items-center gap-2 text-label-lg">
        <span className="animate-ring-shake">
          <Icon name="call" size={20} />
        </span>
        Incoming call{direct ? '' : ` · #${call.name}`}
      </p>

      <div className="flex max-w-full flex-col items-center gap-section pt-gutter-md text-center">
        <span className="relative flex size-32 items-center justify-center lg:size-28" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              className={[
                'absolute inset-0 animate-ring-out rounded-full border-2 opacity-0',
                tone.ring,
              ].join(' ')}
              style={{ animationDelay: `${i * 0.7}s` }}
            />
          ))}
          <span
            className={[
              'relative flex size-full items-center justify-center rounded-full text-display-lg ring-4 ring-inset select-none',
              tone.face,
            ].join(' ')}
          >
            {initials(caller.name)}
          </span>
        </span>
        <div className="flex max-w-full flex-col gap-1">
          <h2 id="ring-who" className="text-display-sm break-words">
            {caller.name}
          </h2>
          <p id="ring-what" className="text-body-lg">
            {direct
              ? 'is calling you'
              : `started a call in #${call.name}${others > 0 ? ` · ${others} more joined` : ''}`}
          </p>
          {busy ? <p className="text-label-md">Answering ends the call you’re in now.</p> : null}
        </div>
      </div>

      <div className="grid w-full max-w-sm grid-cols-2 gap-gutter-md">
        <button
          type="button"
          onClick={decline}
          className={`${bigButton} bg-blocker text-on-blocker hover:bg-[#b91c1c]`}
        >
          <Icon name="call_end" size={24} />
          {direct ? 'Decline' : 'Not now'}
        </button>
        <button
          type="button"
          onClick={answer}
          className={`${bigButton} bg-online text-on-online hover:bg-[#166534]`}
        >
          <Icon name="call" size={24} />
          {direct ? 'Answer' : 'Join'}
        </button>
        <button
          type="button"
          onClick={silence}
          disabled={silenced}
          className="col-span-2 inline-flex min-h-11 items-center justify-center gap-2 rounded-base text-label-lg hover:bg-white/10 disabled:hover:bg-transparent"
        >
          <Icon name={silenced ? 'volume_off' : 'volume_up'} size={18} />
          {silenced ? 'Silenced' : 'Silence the ringtone'}
        </button>
      </div>
    </m.div>
  );
}

const edge: Record<SectionId | 'company', string> = {
  founders: 'border-l-founders',
  bde: 'border-l-bde',
  developers: 'border-l-developers',
  company: 'border-l-on-surface-variant',
};
const SHOWN_MS = 7000;

function ToastCard({ t }: { t: Toast }) {
  const open = useOpenCall();
  const [held, setHeld] = useState(false);
  const missed = t.kind === 'missed';
  // A message goes away by itself (the chat keeps its unread mark); a missed call waits for you.
  useEffect(() => {
    if (missed || held) return;
    const timer = window.setTimeout(() => closeToast(t.id), SHOWN_MS);
    return () => window.clearTimeout(timer);
  }, [missed, held, t.id]);
  const tone = t.channel.kind === 'dm' ? t.author.section : (t.channel.section ?? 'company');

  return (
    <div
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
      className={[
        'relative rounded-md border border-l-4 border-outline-variant bg-surface text-on-surface shadow-2xl',
        missed ? 'border-l-blocker' : edge[tone],
      ].join(' ')}
    >
      <Link
        to={`/chat/${t.channel.id}`}
        onClick={() => closeToast(t.id)}
        className="flex items-start gap-3 rounded-md p-gutter-md pr-14 hover:bg-surface-low"
      >
        <Avatar name={t.author.name} section={t.author.section} size={40} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-title-md">{t.author.name}</span>
          {missed ? (
            <span className="flex items-center gap-1 text-label-lg text-on-blocker-tint">
              <Icon name="phone_missed" size={18} />
              Missed call
            </span>
          ) : (
            <>
              <span className="block text-label-md text-on-surface-variant">
                {t.channel.kind === 'dm' ? 'Direct message' : `#${t.channel.name}`}
                {t.unread > 1 ? ` · ${t.unread > 99 ? '99+' : t.unread} unread` : ''}
              </span>
              <span className="mt-1 line-clamp-2 text-body-lg break-words">{t.text}</span>
            </>
          )}
        </span>
      </Link>
      <span className="absolute top-2 right-2">
        <IconButton
          icon="close"
          label={missed ? 'Dismiss missed call' : 'Dismiss message'}
          onClick={() => closeToast(t.id)}
        />
      </span>
      {missed ? (
        <div className="pr-gutter-md pb-gutter-md pl-17">
          <button
            type="button"
            onClick={() => {
              closeToast(t.id);
              open(t.channel);
            }}
            className="inline-flex min-h-11 items-center gap-2 rounded-base bg-online px-4 text-label-lg text-on-online hover:bg-[#166534]"
          >
            <Icon name="call" size={18} />
            Call back
          </button>
        </div>
      ) : null}
    </div>
  );
}
