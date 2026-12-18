import { createPortal } from 'react-dom';
import { Link, useLocation } from 'react-router';
import { AnimatePresence, m } from 'motion/react';
import type { SectionId } from '@hub/shared/roles.ts';
import { Icon } from '../../components/Icon.tsx';
import { leaveCall, toggleMic, useCall } from './store.ts';
import { TileAvatar, Video, callPlace, callTone, shortName } from './parts.tsx';

const edge: Record<SectionId | 'company', string> = {
  developers: 'border-developers',
  bde: 'border-bde',
  founders: 'border-on-surface-variant',
  company: 'border-on-surface-variant',
};

/** The call you're in, in a small window while you use other pages (or in its own window after "Pop out window"). */
export function CallDock() {
  const status = useCall((s) => s.status);
  const popup = useCall((s) => s.popup);
  const { pathname } = useLocation();
  const inApp = status !== 'idle' && !popup && !pathname.startsWith('/call/');
  return (
    <>
      {popup ? createPortal(<MiniCall fill />, popup.document.body) : null}
      <AnimatePresence>
        {inApp ? (
          <m.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0, transition: { duration: 0.2, ease: [0.2, 0, 0, 1] } }}
            exit={{ opacity: 0, transition: { duration: 0.15 } }}
            // Above the message box as well as the phone's bottom bar, so it never covers Send.
            className="fixed right-gutter-md bottom-36 z-40 w-48 sm:w-56 lg:right-gutter-xl lg:bottom-24 lg:w-72"
          >
            <MiniCall />
          </m.div>
        ) : null}
      </AnimatePresence>
    </>
  );
}

function MiniCall({ fill = false }: { fill?: boolean }) {
  const s = useCall((x) => x);
  if (!s.channel) return null;
  const who = s.people.find((p) => p.id === s.speakerId) ?? s.people[0];
  const track = who?.screen ?? who?.camera;
  let label = '';
  if (s.status === 'joining') label = 'Joining…';
  else if (s.status === 'reconnecting') label = 'Reconnecting…';
  else if (who) label = `${who.isMe ? 'You' : shortName(who.name)}${who.speaking ? ' · Speaking' : ''}`;

  const picture = track ? (
    <Video track={track} mirror={Boolean(who?.isMe && !who.screen)} fit={who?.screen ? 'contain' : 'cover'} />
  ) : who ? (
    <TileAvatar name={who.name} section={who.section} small />
  ) : (
    <Icon name="call" size={24} />
  );
  const area = [
    'relative flex items-center justify-center overflow-hidden bg-[#23242a]',
    fill ? 'min-h-0 flex-1' : 'aspect-video',
  ].join(' ');

  return (
    <section
      aria-label={`Call ${callPlace(s.channel)}`}
      className={[
        'on-dark bg-founders text-on-founders',
        fill
          ? 'flex h-dvh flex-col'
          : `overflow-hidden rounded-md border-2 shadow-2xl ${edge[callTone(s.channel)]}`,
      ].join(' ')}
    >
      {fill ? (
        <div className={area}>{picture}</div>
      ) : (
        <Link to={`/call/${s.channel.id}`} className={`${area} focus-visible:-outline-offset-4`}>
          {picture}
          <span className="sr-only">Open the call {callPlace(s.channel)}</span>
        </Link>
      )}
      <div className="flex items-center justify-between gap-2 p-2">
        <span className="min-w-0 truncate text-label-md">{label}</span>
        <span className="flex shrink-0 gap-1">
          <button
            type="button"
            onClick={toggleMic}
            disabled={s.status !== 'live'}
            aria-label={s.mic ? 'Mute' : 'Unmute'}
            title={s.mic ? 'Mute' : 'Unmute'}
            className="flex size-9 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-60"
          >
            <Icon name={s.mic ? 'mic' : 'mic_off'} size={18} />
          </button>
          <button
            type="button"
            onClick={leaveCall}
            aria-label="Leave call"
            title="Leave call"
            className="flex size-9 items-center justify-center rounded-full bg-blocker text-on-blocker hover:bg-[#b91c1c]"
          >
            <Icon name="call_end" size={18} />
          </button>
        </span>
      </div>
    </section>
  );
}
