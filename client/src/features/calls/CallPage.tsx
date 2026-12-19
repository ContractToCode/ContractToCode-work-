import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { CALL_RING_SECONDS } from '@hub/shared/calls.ts';
import { SECTIONS } from '@hub/shared/roles.ts';
import type { ActiveCall, ChannelSummary, Me } from '@hub/shared/types.ts';
import { AppFrame } from '../../app/AppFrame.tsx';
import { Button } from '../../components/Button.tsx';
import { EmptyState, ErrorState, RowSkeleton } from '../../components/Feedback.tsx';
import { Icon } from '../../components/Icon.tsx';
import { Avatar } from '../../components/Identity.tsx';
import type { IconName } from '../../design/icons.ts';
import { usePageTitle } from '../../lib/hooks.ts';
import { useChannels } from '../chat/api.ts';
import { useActiveCalls } from './api.ts';
import {
  dismissNotice,
  getCall,
  joinCall,
  leaveCall,
  setCall,
  toggleCamera,
  toggleMic,
  toggleScreen,
  turnOnSound,
  useCall,
  type CallChannel,
  type CallPerson,
} from './store.ts';
import {
  CallTimer,
  TileAvatar,
  Video,
  callPlace,
  callTitle,
  callTone,
  shortName,
  toCallChannel,
  useInCall,
} from './parts.tsx';

/** Screens 7 (desktop) and 12 (phone). */
export function CallPage({ me }: { me: Me }) {
  const { id } = useParams();
  const inThis = useInCall(id);
  return inThis ? <LiveCall /> : <Lobby key={id} id={id!} me={me} />;
}

/** Opening a call's address directly (or after it ended): say who's there, and join only when asked. */
function Lobby({ id, me }: { id: string; me: Me }) {
  const channels = useChannels();
  const active = useActiveCalls();
  const other = useCall((s) => (s.status === 'idle' ? null : s.channel));
  const c = channels.data?.channels.find((x) => x.id === id);
  const live = active.data?.calls.find((x) => x.channelId === id);
  const ready = channels.data && active.data;
  const error = channels.error ?? active.error;
  let body: ReactNode;
  if (!ready && error) {
    const retry = () => {
      void channels.refetch();
      void active.refetch();
    };
    body = <ErrorState message={error.message} onRetry={retry} />;
  } else if (!ready) {
    body = <RowSkeleton rows={2} />;
  } else if (!c) {
    body = (
      <EmptyState
        icon="videocam"
        title="This call isn’t available"
        action={
          <Link to="/chat" className="text-label-lg underline underline-offset-4">
            All chats
          </Link>
        }
      >
        It may be in a chat you’re not in.
      </EmptyState>
    );
  } else if (!active.data?.enabled) {
    body = (
      <EmptyState icon="videocam" title="Calls aren’t set up yet">
        A founder needs to connect LiveKit first.
      </EmptyState>
    );
  } else {
    body = <LobbyDetails c={c} live={live} other={other ? callPlace(other) : null} />;
  }
  return (
    <AppFrame
      me={me}
      title={c ? `${callTitle(c)} call` : 'Call'}
      tone={me.section}
      hero={<h1 className="text-display-sm lg:text-display-lg">{c ? callTitle(c) : 'Call'}</h1>}
    >
      {body}
    </AppFrame>
  );
}

function LobbyDetails({
  c,
  live,
  other,
}: {
  c: ChannelSummary;
  live: ActiveCall | undefined;
  other: string | null;
}) {
  const blocked = c.kind === 'dm' && !c.with?.active;
  return (
    <div className="flex max-w-xl flex-col items-start gap-gutter-md">
      <h2 className="text-title-lg">{live ? 'In the call now' : 'No one is in this call'}</h2>
      {live ? (
        <ul className="w-full divide-y divide-outline-variant border-y border-outline-variant">
          {live.people.map((p) => (
            <li key={p.id} className="flex items-center gap-3 py-3">
              <Avatar name={p.name} section={p.section} size={36} />
              <span className="min-w-0 flex-1 truncate text-label-lg">{p.name}</span>
              <span className="text-label-md text-on-surface-variant">{SECTIONS[p.section].short}</span>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="text-body-md text-on-surface-variant">
        {blocked
          ? 'This person’s account is deactivated, so you can’t call them.'
          : `You’ll join with your microphone on and your camera off.${other ? ` This ends your call ${other}.` : ''}`}
      </p>
      <div className="flex flex-wrap items-center gap-gutter-md">
        {blocked ? null : (
          <Button variant="success" icon="videocam" onClick={() => void joinCall(toCallChannel(c))}>
            {live ? 'Join call' : 'Start call'}
          </Button>
        )}
        <Link
          to={`/chat/${c.id}`}
          className="inline-flex min-h-11 items-center text-label-lg underline underline-offset-4"
        >
          Open chat
        </Link>
      </div>
    </div>
  );
}

/** Tiles per row on desktop (three, as in screen 7, for most calls). Full class strings so Tailwind sees them. */
const GRID: Record<number, string> = {
  1: 'lg:grid-cols-1',
  2: 'lg:grid-cols-2',
  3: 'lg:grid-cols-3',
  4: 'lg:grid-cols-4',
  5: 'lg:grid-cols-5',
};
const perRow = (n: number) => (n <= 2 ? Math.max(n, 1) : n <= 9 ? 3 : n <= 16 ? 4 : 5);

const dot = {
  developers: 'bg-developers',
  bde: 'bg-bde',
  founders: 'bg-founders lg:bg-outline', // near-black can't be seen on the dark desktop screen
  company: 'bg-on-surface-variant lg:bg-outline',
};

function LiveCall() {
  const s = useCall((x) => x);
  const navigate = useNavigate();
  const location = useLocation();
  const active = useActiveCalls();
  const c = s.channel!;
  usePageTitle(`${callTitle(c)} call`);
  const from = (location.state as { from?: string } | null)?.from ?? `/chat/${c.id}`;
  // The server knows when the call started, even if the first people have left.
  const started = active.data?.calls.find((x) => x.channelId === c.id)?.startedAt;
  const since = started ? Date.parse(started) : s.startedAt;
  const sharer = s.people.find((p) => p.screen);
  const n = s.people.length;
  const joining = s.status === 'joining';
  const rows = Math.ceil(n / perRow(n)) || 1;

  // Keyboard and screen-reader users start at the call, not where the last page left them.
  const top = useRef<HTMLHeadingElement>(null);
  useEffect(() => top.current?.focus(), []);

  const leave = () => {
    leaveCall();
    void navigate(`/chat/${c.id}`, { replace: true });
  };

  return (
    <div className="plain-mobile on-dark flex h-dvh flex-col bg-surface text-on-surface lg:bg-founders lg:px-gutter-lg lg:text-on-founders">
      <header className="flex items-center gap-3 border-b border-outline-variant px-gutter-md py-3 lg:border-on-surface-variant lg:px-0 lg:py-gutter-lg">
        <Link
          to={from}
          className="inline-flex shrink-0 items-center gap-2 rounded-sm text-label-lg max-lg:-ml-2 max-lg:size-11 max-lg:justify-center max-lg:hover:bg-surface-mid lg:min-h-10 lg:border lg:border-outline lg:px-3.5 lg:hover:bg-white/10"
        >
          <Icon name="arrow_back" size={20} />
          <span className="max-lg:sr-only">Back to Hub</span>
        </Link>
        <h1
          ref={top}
          tabIndex={-1}
          className="flex min-w-0 items-center gap-2 text-title-lg outline-none max-lg:flex-1"
        >
          {c.kind === 'dm' ? null : (
            <span
              aria-hidden="true"
              className={['size-2.5 shrink-0 rounded-full', dot[callTone(c)]].join(' ')}
            />
          )}
          <span className="truncate">{callTitle(c)}</span>
        </h1>
        {joining ? null : (
          <p className="shrink-0 text-label-md text-on-surface-variant lg:text-outline">
            {n} in call · <CallTimer since={since} />
          </p>
        )}
        <PopOut onUnsupported={() => void navigate(from)} />
      </header>

      <div className="px-gutter-md lg:px-0">
        {s.status === 'reconnecting' ? (
          <Line icon="wifi_off">Your connection dropped. Reconnecting…</Line>
        ) : null}
        {s.soundBlocked && s.status === 'live' ? (
          <Line icon="info" action={{ label: 'Turn on sound', run: turnOnSound }}>
            Your browser paused the sound.
          </Line>
        ) : null}
        {c.kind === 'dm' && s.status === 'live' && n === 1 ? (
          <Ringing
            key={c.id}
            channel={c}
            live={active.data?.calls.find((x) => x.channelId === c.id)}
            since={since}
          />
        ) : null}
        {s.notice ? (
          <Line icon="info" action={{ label: 'Dismiss', run: dismissNotice }}>
            {s.notice}
          </Line>
        ) : null}
      </div>

      <main
        aria-label="People in the call"
        className="flex min-h-0 flex-1 flex-col p-gutter-md lg:px-0 lg:py-gutter-lg"
      >
        {joining ? (
          <p role="status" className="m-auto text-body-lg">
            Joining {callTitle(c)}…
          </p>
        ) : sharer ? (
          <div className="flex min-h-0 flex-1 flex-col gap-2 lg:flex-row lg:gap-gutter-md">
            <figure className="relative min-h-48 flex-1 overflow-hidden rounded-md border border-outline-variant bg-[#23242a] lg:min-h-0 lg:border-on-surface-variant">
              <Video track={sharer.screen!} fit="contain" />
              <figcaption className="absolute bottom-2 left-2 rounded-sm bg-founders px-2 py-1 text-label-md text-on-founders">
                {sharer.isMe ? 'You’re sharing your screen' : `${sharer.name}’s screen`}
              </figcaption>
            </figure>
            <ul
              aria-label="People"
              tabIndex={0}
              className="grid shrink-0 grid-flow-col auto-cols-[9rem] gap-2 overflow-x-auto lg:w-64 lg:grid-flow-row lg:auto-cols-auto lg:auto-rows-min lg:overflow-x-hidden lg:overflow-y-auto"
            >
              {s.people.map((p) => (
                <Tile key={p.id} p={p} className="aspect-video" strip />
              ))}
            </ul>
          </div>
        ) : (
          <div
            className="flex min-h-0 flex-1 overflow-y-auto [container-type:size]"
            tabIndex={n > 4 ? 0 : undefined}
          >
            <ul
              aria-label="People"
              className={[
                'm-auto grid w-full gap-2 max-lg:min-h-full max-lg:auto-rows-[minmax(9rem,1fr)] lg:max-w-(--fit) lg:gap-gutter-md',
                n <= 2 ? 'grid-cols-1' : 'grid-cols-2',
                GRID[perRow(n)],
              ].join(' ')}
              // Desktop: as wide as possible while every 16:9 row still fits the space there is (cqh = height of this area).
              style={
                {
                  '--fit': `calc((100cqh - ${rows - 1}rem) / ${rows} * ${((16 / 9) * perRow(n)).toFixed(3)})`,
                } as CSSProperties
              }
            >
              {s.people.map((p) => (
                <Tile key={p.id} p={p} className="lg:aspect-video" />
              ))}
            </ul>
          </div>
        )}
      </main>

      <Controls onLeave={leave} />
    </div>
  );
}

/** You called someone directly and they aren't here yet. */
function Ringing({
  channel,
  live,
  since,
}: {
  channel: CallChannel;
  live: ActiveCall | undefined;
  since: number;
}) {
  const navigate = useNavigate();
  const [over, setOver] = useState(false);
  useEffect(() => {
    const left = since + CALL_RING_SECONDS * 1000 - Date.now();
    const t = window.setTimeout(() => setOver(true), Math.max(left, 0));
    return () => window.clearTimeout(t);
  }, [since]);
  const write = { label: 'Send a message', run: () => void navigate(`/chat/${channel.id}`) };
  if (live?.declined.length) {
    return (
      <Line icon="call_end" action={write}>
        {channel.name} can’t talk right now.
      </Line>
    );
  }
  if (over) {
    return (
      <Line icon="info" action={write}>
        {channel.name} hasn’t answered.
      </Line>
    );
  }
  return <Line icon="call">Ringing {channel.name}…</Line>;
}

function Line({
  icon,
  children,
  action,
}: {
  icon: IconName;
  children: ReactNode;
  action?: { label: string; run: () => void };
}) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-outline-variant py-2 text-label-lg lg:border-on-surface-variant">
      <p role="alert" className="flex items-center gap-2">
        <Icon name={icon} size={20} className="shrink-0" />
        {children}
      </p>
      {action ? (
        <button
          type="button"
          onClick={action.run}
          className="min-h-9 shrink-0 px-1 underline underline-offset-4"
        >
          {action.label}
        </button>
      ) : null}
    </div>
  );
}

/** `strip`: the small tiles next to a shared screen, where the initials move up to leave room for the name. */
function Tile({ p, className, strip = false }: { p: CallPerson; className: string; strip?: boolean }) {
  return (
    <li
      className={[
        'relative flex min-h-0 min-w-0 items-center justify-center overflow-hidden rounded-md border-2 bg-surface-low lg:bg-[#1d1e24]',
        // Blue edge = speaking (screens 7 and 12), with the sound icon so it isn't colour alone.
        p.speaking ? 'border-developers' : 'border-outline-variant lg:border-[#3a3b42]',
        className,
      ].join(' ')}
    >
      {p.camera ? (
        <Video track={p.camera} mirror={p.isMe} />
      ) : (
        <span className={strip ? 'inline-flex max-lg:mb-6' : 'inline-flex'}>
          <TileAvatar name={p.name} section={p.section} small={strip} />
        </span>
      )}
      <span
        className={[
          'absolute bottom-2 left-2 flex max-w-[calc(100%-1rem)] items-center gap-1.5 rounded-sm px-2 py-1 text-label-md',
          p.camera ? 'bg-founders text-on-founders' : '',
        ].join(' ')}
      >
        {p.mic ? null : (
          <>
            <Icon name="mic_off" size={16} className="shrink-0" />
            <span className="sr-only">Muted:</span>
          </>
        )}
        <span className="truncate lg:hidden">{p.isMe ? 'You' : shortName(p.name)}</span>
        <span className="truncate max-lg:hidden">
          {p.isMe ? 'You' : p.name} · {SECTIONS[p.section].short}
        </span>
      </span>
      <span className="absolute top-2 right-2 flex items-center gap-1.5">
        {p.weak ? (
          <span className="rounded-sm bg-founders px-2 py-1 text-label-md text-on-founders">
            Weak connection
          </span>
        ) : null}
        {p.speaking ? (
          <span
            className={[
              'rounded-sm p-1',
              p.camera ? 'bg-founders text-on-founders' : 'text-developers lg:text-on-founders',
            ].join(' ')}
          >
            <Icon name="graphic_eq" size={18} />
            <span className="sr-only">Speaking</span>
          </span>
        ) : null}
      </span>
    </li>
  );
}

/** Phones can't share their screen from a browser: then there's no button. */
const canShare = typeof navigator.mediaDevices?.getDisplayMedia === 'function';

function Controls({ onLeave }: { onLeave: () => void }) {
  const s = useCall((x) => x);
  const off = s.status !== 'live' || s.busy !== null;
  return (
    <div
      role="group"
      aria-label="Call controls"
      className="safe-bottom border-t border-outline-variant lg:border-on-surface-variant"
    >
      <div className="flex items-center justify-around gap-3 px-gutter-md py-3 lg:justify-center lg:gap-gutter-md lg:py-gutter-md">
        <Control
          icon={s.mic ? 'mic' : 'mic_off'}
          label={s.mic ? 'Mute' : 'Unmute'}
          onClick={toggleMic}
          off={off}
        />
        <Control
          icon={s.camera ? 'videocam' : 'videocam_off'}
          label={s.camera ? 'Stop video' : 'Start video'}
          onClick={toggleCamera}
          off={off}
        />
        {canShare ? (
          <Control
            icon="present_to_all"
            label={s.sharing ? 'Stop sharing' : 'Share screen'}
            onClick={toggleScreen}
            off={off}
            className="max-lg:hidden"
          />
        ) : null}
        <button
          type="button"
          onClick={onLeave}
          className="inline-flex h-12 w-14 items-center justify-center gap-2 rounded-full bg-blocker text-label-lg text-on-blocker hover:bg-[#b91c1c] lg:h-10 lg:w-auto lg:rounded-sm lg:px-5"
        >
          <Icon name="call_end" size={20} />
          <span className="max-lg:sr-only">Leave call</span>
        </button>
      </div>
    </div>
  );
}

/** Round icon buttons on phones (screen 12), labelled buttons on desktop (screen 7). */
function Control({
  icon,
  label,
  onClick,
  off,
  className = '',
}: {
  icon: IconName;
  label: string;
  onClick: () => void;
  /** Can't be used for a moment. Not `disabled`, so the keyboard focus stays on it. */
  off: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={off ? undefined : onClick}
      aria-disabled={off || undefined}
      className={[
        'inline-flex size-12 items-center justify-center gap-2 rounded-full border border-field text-label-lg hover:bg-surface-mid lg:h-10 lg:w-auto lg:rounded-sm lg:border-outline lg:bg-white/10 lg:px-4 lg:hover:bg-white/20',
        className,
      ].join(' ')}
    >
      <Icon name={icon} size={20} />
      <span className="max-lg:sr-only">{label}</span>
    </button>
  );
}

type WithPip = Window & { documentPictureInPicture?: { requestWindow(o: object): Promise<Window> } };

/**
 * Moves the call into its own small window that stays on top of other apps (Chrome and Edge).
 * Other browsers: back to the Hub, with the call in the floating window there.
 */
function PopOut({ onUnsupported }: { onUnsupported: () => void }) {
  const popup = useCall((s) => s.popup);
  const open = async () => {
    const pip = (window as WithPip).documentPictureInPicture;
    if (!pip) return onUnsupported();
    let w: Window;
    try {
      w = await pip.requestWindow({ width: 320, height: 240 });
    } catch {
      return onUnsupported();
    }
    if (getCall().status === 'idle') return w.close(); // the call ended meanwhile
    w.document.title = 'Call — Team Hub';
    w.document.documentElement.lang = 'en';
    for (const el of document.querySelectorAll('link[rel="stylesheet"], style')) {
      w.document.head.append(el.cloneNode(true));
    }
    w.addEventListener('pagehide', () => setCall({ popup: null }));
    setCall({ popup: w });
  };
  return (
    <button
      type="button"
      onClick={() => (popup ? popup.close() : void open())}
      className="ml-auto hidden min-h-10 items-center gap-2 rounded-sm border border-outline px-3.5 text-label-lg hover:bg-white/10 lg:inline-flex"
    >
      <Icon name="picture_in_picture_alt" size={18} />
      {popup ? 'Close small window' : 'Pop out window'}
    </button>
  );
}
