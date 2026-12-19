import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router';
import type { SectionId } from '@hub/shared/roles.ts';
import { CHANNEL_ORDER, MESSAGE_MAX } from '@hub/shared/chat.ts';
import { addDays, istDate } from '@hub/shared/updates.ts';
import type { ChannelSummary, ChatMessage, Me } from '@hub/shared/types.ts';
import { AppFrame } from '../../app/AppFrame.tsx';
import { Avatar } from '../../components/Identity.tsx';
import { Button, IconButton } from '../../components/Button.tsx';
import { EmptyState, ErrorState, RowSkeleton } from '../../components/Feedback.tsx';
import { Icon } from '../../components/Icon.tsx';
import { Modal } from '../../components/Modal.tsx';
import { inputClass } from '../../components/Field.tsx';
import { formatDay, istTime } from '../../lib/format.ts';
import { BackgroundAlertsOffer } from '../alerts/AlertSettings.tsx';
import { useActiveCalls } from '../calls/api.ts';
import { toCallChannel, useInCall, useOpenCall } from '../calls/parts.tsx';
import {
  flatten,
  useChannels,
  useChatPeople,
  useMarkRead,
  useMessages,
  useOutbox,
  useSend,
  useStartDm,
} from './api.ts';

// Full class strings so Tailwind sees them. Company channel uses neutral greys.
type Tone = SectionId | 'company';
const toneOf = (c: ChannelSummary): Tone =>
  c.kind === 'dm' ? (c.with?.section ?? 'founders') : (c.section ?? 'company');
const activeRow: Record<Tone, string> = {
  developers: 'bg-developers-tint text-on-developers-tint',
  bde: 'bg-bde-tint text-on-bde-tint',
  founders: 'bg-founders-tint text-on-founders-tint',
  company: 'bg-surface-mid text-on-surface',
};
const badge: Record<Tone, string> = {
  developers: 'bg-developers text-on-developers',
  bde: 'bg-bde text-on-bde',
  founders: 'bg-founders text-on-founders',
  company: 'bg-on-surface-variant text-surface',
};
/** Unread: tinted, with a bar in the channel's colour, so it stands out without reading the number. */
const unreadRow: Record<Tone, string> = {
  developers: 'bg-developers-tint text-on-developers-tint shadow-[inset_3px_0_0_var(--color-developers)]',
  bde: 'bg-bde-tint text-on-bde-tint shadow-[inset_3px_0_0_var(--color-bde)]',
  founders: 'bg-founders-tint text-on-founders-tint shadow-[inset_3px_0_0_var(--color-founders)]',
  company: 'bg-surface-mid text-on-surface shadow-[inset_3px_0_0_var(--color-on-surface-variant)]',
};
const rule: Record<Tone, string> = {
  developers: 'border-developers',
  bde: 'border-bde',
  founders: 'border-founders',
  company: 'border-outline',
};
const dot: Record<Tone, string> = {
  developers: 'bg-developers',
  bde: 'bg-bde',
  founders: 'bg-founders',
  company: 'bg-on-surface-variant',
};
const chip: Record<Tone, string> = {
  developers: 'bg-developers-tint text-on-developers-tint',
  bde: 'bg-bde-tint text-on-bde-tint',
  founders: 'bg-founders-tint text-on-founders-tint',
  company: 'bg-surface-mid text-on-surface',
};

const title = (c: ChannelSummary) => (c.kind === 'dm' ? c.name : `#${c.name}`);
const sortChannels = (cs: ChannelSummary[]) =>
  [...cs].sort(
    (a, b) => (CHANNEL_ORDER[a.section ?? a.kind] ?? 9) - (CHANNEL_ORDER[b.section ?? b.kind] ?? 9),
  );
const sortDms = (cs: ChannelSummary[]) =>
  [...cs].sort((a, b) => (b.last?.at ?? '').localeCompare(a.last?.at ?? '') || a.name.localeCompare(b.name));

/** Online status is null for people outside your section: then nothing is shown. */
function OnlineText({ online }: { online: boolean | null }) {
  if (online === null) return null;
  return (
    <span
      className={[
        'inline-flex shrink-0 items-center gap-1.5 text-label-md',
        online ? 'text-on-online-tint' : 'text-on-surface-variant',
      ].join(' ')}
    >
      <span
        aria-hidden="true"
        className={[
          'size-2.5 rounded-full',
          online ? 'bg-online' : 'border-2 border-on-surface-variant',
        ].join(' ')}
      />
      {online ? 'Online' : 'Offline'}
    </span>
  );
}
const whenShort = (iso: string) => {
  const day = istDate(new Date(iso));
  return day === istDate(new Date()) ? istTime(iso) : formatDay(day, 'dayMonth');
};
const unreadWords = (n: number) => `${n} unread message${n === 1 ? '' : 's'}`;

export function ChatPage({ me }: { me: Me }) {
  const { id } = useParams();
  const channels = useChannels();
  const all = channels.data?.channels ?? [];
  const rooms = sortChannels(all.filter((c) => c.kind !== 'dm'));
  const dms = sortDms(all.filter((c) => c.kind === 'dm'));
  const current = id ? all.find((c) => c.id === id) : undefined;
  const wide = useWide();

  // Desktop shows a conversation at all times: open the first channel.
  if (!id && wide && rooms[0]) return <Navigate to={`/chat/${rooms[0].id}`} replace />;

  const list = <ChannelList rooms={rooms} dms={dms} activeId={id} me={me} loading={channels.isPending} />;
  // Phone header shortcut to the next unread chat, in list order (screen 11: "#bde (2)").
  const otherUnread = [...rooms, ...dms].find((c) => c.id !== id && c.unread > 0);

  return (
    <AppFrame
      me={me}
      title={current ? `${title(current)} · Chat` : 'Chat'}
      tone={me.section}
      heroMobileOnly
      plainOnMobile={Boolean(id)}
      bleed
      joinsCall={id}
      hero={
        id ? (
          <div className="flex w-full items-center gap-2">
            <Link
              to="/chat"
              aria-label="All chats"
              className="-ml-2 inline-flex size-11 shrink-0 items-center justify-center rounded-sm hover:bg-surface-mid"
            >
              <Icon name="arrow_back" size={22} />
            </Link>
            {current ? (
              <h1 className="flex min-w-0 flex-1 items-center gap-2 text-title-lg">
                {current.kind === 'dm' ? null : (
                  <span
                    aria-hidden
                    className={['size-2.5 shrink-0 rounded-full', dot[toneOf(current)]].join(' ')}
                  />
                )}
                <span className="truncate">{title(current)}</span>
              </h1>
            ) : (
              <h1 className="flex-1 text-title-lg">Chat</h1>
            )}
            {otherUnread ? (
              <Link
                to={`/chat/${otherUnread.id}`}
                className={[
                  'inline-flex min-h-8 shrink-0 items-center rounded-sm px-2.5 text-label-md',
                  chip[toneOf(otherUnread)],
                ].join(' ')}
              >
                {title(otherUnread)} ({otherUnread.unread})<span className="sr-only"> unread, open it</span>
              </Link>
            ) : null}
            {current ? <CallButton channel={current} compact /> : null}
          </div>
        ) : (
          <h1 className="text-display-sm">Chat</h1>
        )
      }
    >
      <div className="lg:page lg:grid lg:h-[calc(100dvh-4rem-var(--call-bar))] lg:grid-cols-12 lg:gap-0">
        <aside
          aria-label="Chats"
          className={[
            'lg:col-span-3 lg:overflow-y-auto lg:border-r lg:border-outline-variant lg:py-gutter-lg lg:pr-gutter-lg',
            id ? 'max-lg:hidden' : 'page py-gutter-lg lg:px-0',
          ].join(' ')}
        >
          {channels.isError && !channels.data ? (
            <ErrorState message={channels.error.message} onRetry={() => void channels.refetch()} />
          ) : (
            <>
              {channels.isError ? <StaleNotice onRetry={() => void channels.refetch()} /> : null}
              {list}
            </>
          )}
        </aside>
        {id ? (
          <section className="flex min-h-0 flex-col lg:col-span-9 lg:pl-gutter-lg">
            {current ? (
              <Conversation key={current.id} channel={current} me={me} />
            ) : channels.isPending ? (
              <div className="page lg:px-0 lg:pt-gutter-lg">
                <RowSkeleton rows={4} />
              </div>
            ) : channels.isError ? (
              // On desktop the list beside this already says so, with its own "Try again".
              <div className="page lg:hidden">
                <ErrorState message={channels.error.message} onRetry={() => void channels.refetch()} />
              </div>
            ) : (
              <div className="page lg:px-0 lg:pt-gutter-lg">
                <EmptyState
                  icon="chat_bubble"
                  title="This chat isn’t available"
                  action={
                    <Link to="/chat" className="text-label-lg underline underline-offset-4">
                      All chats
                    </Link>
                  }
                >
                  It may have been removed, or you’re not in it.
                </EmptyState>
              </div>
            )}
          </section>
        ) : (
          <section className="hidden lg:col-span-9 lg:block" />
        )}
      </div>
    </AppFrame>
  );
}

/** Start, join or go back to this channel's call. Nothing shows until calls are set up. */
function CallButton({ channel, compact = false }: { channel: ChannelSummary; compact?: boolean }) {
  const { data } = useActiveCalls();
  const open = useOpenCall();
  const inThis = useInCall(channel.id);
  if (!data?.enabled || (channel.kind === 'dm' && !channel.with?.active)) return null;
  const live = data.calls.some((c) => c.channelId === channel.id);
  const label = inThis ? 'Return to call' : live ? 'Join live call' : 'Start call';
  const go = () => open(toCallChannel(channel));
  if (compact) {
    // On phones the green bar already offers a live call; this button starts one.
    return live && !inThis ? null : (
      <IconButton icon="videocam" label={label} onClick={go} className="size-11! shrink-0 text-on-surface!" />
    );
  }
  return (
    <Button
      variant={live || inThis ? 'success' : 'secondary'}
      size="sm"
      icon="videocam"
      onClick={go}
      className="ml-auto"
    >
      {label}
    </Button>
  );
}

/** "Live" beside a channel in the list. */
function LiveMark({ id }: { id: string }) {
  const live = useActiveCalls().data?.calls.some((c) => c.channelId === id);
  return live ? (
    <span className="inline-flex shrink-0 items-center gap-1 text-label-md font-normal text-on-online-tint">
      <Icon name="videocam" size={16} />
      Live
    </span>
  ) : null;
}

/** True at desktop width (the two-pane layout). */
function useWide(): boolean {
  const query = '(min-width: 1024px)';
  const [wide, setWide] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setWide(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return wide;
}

function ChannelList({
  rooms,
  dms,
  activeId,
  me,
  loading,
}: {
  rooms: ChannelSummary[];
  dms: ChannelSummary[];
  activeId: string | undefined;
  me: Me;
  loading: boolean;
}) {
  const [picking, setPicking] = useState(false);
  if (loading) return <RowSkeleton rows={4} />;
  return (
    <>
      <BackgroundAlertsOffer />
      <h2 className="pb-2 text-label-md text-on-surface-variant">Channels</h2>
      <ul className="flex flex-col gap-1">
        {rooms.map((c) => (
          <ChannelRow key={c.id} c={c} active={c.id === activeId} />
        ))}
      </ul>
      <div className="mt-gutter-lg flex items-center justify-between pb-2">
        <h2 className="text-label-md text-on-surface-variant">Direct messages</h2>
        <Button variant="text" size="sm" icon="add" onClick={() => setPicking(true)}>
          New message
        </Button>
      </div>
      {dms.length ? (
        <ul className="flex flex-col gap-1">
          {dms.map((c) => (
            <ChannelRow key={c.id} c={c} active={c.id === activeId} />
          ))}
        </ul>
      ) : (
        <p className="px-3 text-body-md text-on-surface-variant">No direct messages yet.</p>
      )}
      <NewMessage open={picking} onClose={() => setPicking(false)} me={me} />
    </>
  );
}

function ChannelRow({ c, active }: { c: ChannelSummary; active: boolean }) {
  const tone = toneOf(c);
  return (
    <li>
      <Link
        to={`/chat/${c.id}`}
        aria-current={active ? 'page' : undefined}
        className={[
          'flex min-h-11 items-center gap-3 rounded-sm px-3 py-2.5 transition-colors duration-100',
          active ? activeRow[tone] : c.unread ? unreadRow[tone] : 'hover:bg-surface-low',
        ].join(' ')}
      >
        {c.kind === 'dm' && c.with ? (
          <span className="relative">
            <Avatar name={c.with.name} section={c.with.section} size={32} muted={!c.with.active} />
            {c.with.online ? (
              <span className="absolute -right-0.5 -bottom-0.5 size-3 rounded-full border-2 border-surface bg-online">
                <span className="sr-only">, online</span>
              </span>
            ) : null}
          </span>
        ) : (
          <span aria-hidden className={['size-2 shrink-0 rounded-full lg:hidden', dot[tone]].join(' ')} />
        )}
        <span className="min-w-0 flex-1">
          <span className={['flex items-center gap-2 text-label-lg', c.unread ? 'font-bold!' : ''].join(' ')}>
            <span className="truncate">{title(c)}</span>
            <LiveMark id={c.id} />
            {c.unread && c.last ? (
              <span className="ml-auto shrink-0 text-label-md tabular">{whenShort(c.last.at)}</span>
            ) : null}
          </span>
          {c.last ? (
            <span
              className={[
                'block truncate text-label-md',
                c.unread ? 'font-semibold!' : active ? 'opacity-80' : 'text-on-surface-variant',
                c.kind === 'dm' || c.unread ? '' : 'lg:hidden',
              ].join(' ')}
            >
              {c.kind === 'dm' ? '' : `${c.last.author.split(' ')[0]}: `}
              {c.last.text}
            </span>
          ) : null}
        </span>
        {c.unread ? (
          <span
            className={[
              'inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full px-1.5 text-label-lg tabular',
              badge[tone],
            ].join(' ')}
          >
            <span aria-hidden>{c.unread > 99 ? '99+' : c.unread}</span>
            <span className="sr-only">{unreadWords(c.unread)}</span>
          </span>
        ) : null}
      </Link>
    </li>
  );
}

function NewMessage({ open, onClose, me }: { open: boolean; onClose: () => void; me: Me }) {
  const people = useChatPeople(open);
  const start = useStartDm();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const searchId = useId();
  const shown = (people.data?.people ?? []).filter((p) =>
    p.name.toLowerCase().includes(q.trim().toLowerCase()),
  );
  return (
    <Modal open={open} onClose={onClose} title="New message">
      <label htmlFor={searchId} className="text-label-lg">
        Find a person
      </label>
      <input
        id={searchId}
        data-autofocus
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Name…"
        autoComplete="off"
        className={[inputClass, 'mt-1 min-h-11 w-full'].join(' ')}
      />
      {people.isPending ? (
        <div className="mt-3">
          <RowSkeleton rows={3} />
        </div>
      ) : people.isError ? (
        <div className="mt-3">
          <ErrorState message={people.error.message} onRetry={() => void people.refetch()} />
        </div>
      ) : shown.length ? (
        <ul className="mt-3 max-h-80 divide-y divide-outline-variant overflow-y-auto border-y border-outline-variant">
          {shown.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                disabled={start.isPending}
                onClick={() =>
                  start.mutate(p.id, {
                    onSuccess: ({ channel }) => {
                      onClose();
                      setQ('');
                      void navigate(`/chat/${channel.id}`, { state: { focusComposer: true } });
                    },
                  })
                }
                className="flex min-h-12 w-full items-center gap-3 px-1 py-2 text-left hover:bg-surface-low disabled:opacity-60"
              >
                <Avatar name={p.name} section={p.section} size={32} />
                <span className="min-w-0 flex-1 truncate text-label-lg">{p.name}</span>
                <OnlineText online={p.online} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-body-md text-on-surface-variant">
          {q.trim() ? `No one called “${q.trim()}”.` : me ? 'No one else is here yet.' : ''}
        </p>
      )}
      {start.error ? (
        <p role="alert" className="mt-2 text-label-md text-on-blocker-tint">
          {start.error.message}
        </p>
      ) : null}
    </Modal>
  );
}

/** A refresh failed but we still have what was loaded: say so quietly and keep it on screen. */
function StaleNotice({ onRetry }: { onRetry: () => void }) {
  return (
    <p role="status" className="flex flex-wrap items-center gap-x-3 py-2 text-label-md text-on-blocker-tint">
      Couldn’t refresh, so this may be out of date.
      <Button variant="text" size="sm" onClick={onRetry}>
        Try again
      </Button>
    </p>
  );
}

function dayLabel(date: string, today: string, yesterday: string) {
  if (date === today) return 'Today';
  if (date === yesterday) return 'Yesterday';
  return formatDay(date);
}

function Conversation({ channel, me }: { channel: ChannelSummary; me: Me }) {
  const tone = toneOf(channel);
  const q = useMessages(channel.id);
  const messages = useMemo(() => flatten(q.data), [q.data]);
  const outbox = useOutbox(channel.id);
  const { send, retry, discard } = useSend(channel.id);
  const markRead = useMarkRead();
  const paneRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const firstId = messages[0]?.id;
  const savedId = messages.at(-1)?.id;
  const lastId = outbox.at(-1)?.clientId ?? savedId;
  const lastMine = outbox.length > 0 || messages.at(-1)?.author.id === me.id;
  const shownOnce = useRef(false);
  const [away, setAway] = useState(false);

  // Where your unread messages begin. Set once, from the count when you opened the chat, so the line stays while you
  // read (opening a chat marks it read at once). Also set when messages come in while the page is hidden.
  const [unreadAtOpen] = useState(channel.unread);
  const [newFrom, setNewFrom] = useState<string | null>(null);
  const [counted, setCounted] = useState(false);
  if (!counted && q.isSuccess && !q.isFetching) {
    setCounted(true);
    setNewFrom(firstUnread(messages, unreadAtOpen, me.id));
  }
  const lastSeen = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (document.visibilityState === 'visible') lastSeen.current = savedId;
    const back = () => {
      if (document.visibilityState !== 'visible') return;
      const i = messages.findIndex((x) => x.id === lastSeen.current);
      const next = i >= 0 ? messages.slice(i + 1).find((x) => x.author.id !== me.id) : undefined;
      if (next) setNewFrom(next.id);
      lastSeen.current = savedId;
    };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [messages, savedId, me.id]);
  const newAt = newFrom ? messages.findIndex((x) => x.id === newFrom) : -1;
  const newCount = newAt < 0 ? 0 : messages.slice(newAt).filter((x) => x.author.id !== me.id).length;
  const newLine = useRef<HTMLParagraphElement>(null);
  // More unread than fits: start reading at the first one, not at the end.
  useLayoutEffect(() => {
    const line = newLine.current;
    if (newFrom && line && line.getBoundingClientRect().top < 120) line.scrollIntoView({ block: 'center' });
  }, [newFrom]);

  // Follow new messages when you're at the bottom (or just sent one).
  useLayoutEffect(() => {
    if (!lastId) return;
    if (!shownOnce.current || atBottom.current || lastMine) endRef.current?.scrollIntoView({ block: 'end' });
    shownOnce.current = true;
  }, [lastId, lastMine]);

  // Older messages are added above: keep the same distance from the bottom, so what you were reading stays put.
  // The pane scrolls on desktop, the page itself on phones.
  const scroller = () => {
    const pane = paneRef.current;
    return pane && getComputedStyle(pane).overflowY === 'auto' ? pane : document.documentElement;
  };
  const fromBottom = useRef<number | null>(null);
  const loadOlder = () => {
    const el = scroller();
    fromBottom.current = el.scrollHeight - el.scrollTop;
    void q.fetchNextPage().then((r) => {
      if (r.isError) fromBottom.current = null;
    });
  };
  useLayoutEffect(() => {
    if (fromBottom.current === null) return;
    const el = scroller();
    el.scrollTop = el.scrollHeight - fromBottom.current;
    fromBottom.current = null;
  }, [firstId]);

  useEffect(() => {
    const el = endRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        atBottom.current = Boolean(e?.isIntersecting);
        setAway(!atBottom.current);
      },
      { rootMargin: '0px 0px 120px 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Reading a channel marks it read (only while the page is in front).
  const marked = useRef<string | null>(null);
  const { mutate: mark } = markRead;
  useEffect(() => {
    const tryMark = () => {
      if (!savedId || marked.current === savedId || document.visibilityState !== 'visible') return;
      marked.current = savedId;
      mark(
        { channelId: channel.id, lastId: savedId },
        // Didn't get through: try again next time you come back to the page or a message arrives.
        { onError: () => (marked.current = marked.current === savedId ? null : marked.current) },
      );
    };
    tryMark();
    document.addEventListener('visibilitychange', tryMark);
    return () => document.removeEventListener('visibilitychange', tryMark);
  }, [savedId, channel.id, mark]);

  const today = istDate(new Date());
  const yesterday = addDays(today, -1);
  const dm = channel.kind === 'dm' ? channel.with : null;
  const live = useActiveCalls().data?.calls.some((c) => c.channelId === channel.id);

  return (
    <>
      <header
        className={[
          'hidden items-center gap-3 border-b-2 py-gutter-md lg:flex lg:pt-gutter-lg',
          rule[tone],
        ].join(' ')}
      >
        {dm ? (
          <>
            <Avatar name={dm.name} section={dm.section} size={32} muted={!dm.active} />
            <h1 className="text-title-md">{dm.name}</h1>
            {dm.active ? (
              <OnlineText online={dm.online} />
            ) : (
              <span className="text-label-md text-on-surface-variant">Deactivated</span>
            )}
          </>
        ) : (
          <>
            <h1 className={['rounded-sm px-2.5 py-1 text-label-lg', badge[tone]].join(' ')}>
              {title(channel)}
            </h1>
            <span className="text-label-md text-on-surface-variant">
              {channel.memberCount} {channel.memberCount === 1 ? 'member' : 'members'}
              {live ? ' · Live call active' : ''}
            </span>
          </>
        )}
        <CallButton channel={channel} />
      </header>
      <div
        className={['h-0.5 lg:hidden', tone === 'company' ? 'bg-outline' : dot[tone]].join(' ')}
        aria-hidden
      />

      <div ref={paneRef} className="page min-h-0 flex-1 lg:overflow-y-auto lg:px-0">
        {q.isPending ? (
          <div className="pt-gutter-md">
            <RowSkeleton rows={4} />
          </div>
        ) : q.isError && !q.data ? (
          <div className="pt-gutter-md">
            <ErrorState message={q.error.message} onRetry={() => void q.refetch()} />
          </div>
        ) : (
          <>
            {q.hasNextPage ? (
              <div className="flex justify-center pt-gutter-md">
                <Button variant="secondary" size="sm" busy={q.isFetchingNextPage} onClick={loadOlder}>
                  Load older messages
                </Button>
              </div>
            ) : null}
            {q.isFetchNextPageError ? (
              <p role="status" className="pt-2 text-center text-label-md text-on-blocker-tint">
                Older messages didn’t load. Try again.
              </p>
            ) : null}
            {messages.length === 0 && outbox.length === 0 ? (
              <p className="py-section text-body-lg text-on-surface-variant">
                {dm
                  ? `This is the start of your messages with ${dm.name}.`
                  : `No messages in ${title(channel)} yet. Say hello.`}
              </p>
            ) : null}
            <div role="log" aria-label={`Messages in ${title(channel)}`}>
              <ol className="pb-24 lg:pb-gutter-md">
                {messages.map((m, i) => {
                  const day = istDate(new Date(m.createdAt));
                  const prevDay = i > 0 ? istDate(new Date(messages[i - 1]!.createdAt)) : null;
                  return (
                    <li key={m.id}>
                      {day !== prevDay ? (
                        <p className="flex items-center gap-3 pt-gutter-md pb-1 text-label-md text-on-surface-variant">
                          <span className="h-px flex-1 bg-outline-variant" aria-hidden />
                          {dayLabel(day, today, yesterday)}
                          <span className="h-px flex-1 bg-outline-variant" aria-hidden />
                        </p>
                      ) : null}
                      {m.id === newFrom && !lastMine ? (
                        <p
                          ref={newLine}
                          className="flex items-center gap-3 py-2 text-label-lg text-on-blocker-tint"
                        >
                          <span className="h-0.5 flex-1 bg-blocker" aria-hidden />
                          {newCount === 1 ? '1 new message' : `${newCount} new messages`}
                          <span className="h-0.5 flex-1 bg-blocker" aria-hidden />
                        </p>
                      ) : null}
                      <MessageRow m={m} divider={day === prevDay && (m.id !== newFrom || lastMine)} />
                    </li>
                  );
                })}
                {outbox.map((o) => (
                  <li key={o.clientId}>
                    <MessageRow
                      m={{ id: o.clientId, author: me, text: o.text, createdAt: o.createdAt, about: null }}
                      divider
                      sending={!o.error}
                    />
                    {o.error ? (
                      <div className="flex flex-wrap items-center gap-x-3 pb-3 pl-11 text-label-md text-on-blocker-tint lg:pl-14">
                        <span>Not sent. {o.error}</span>
                        <Button variant="text" size="sm" onClick={() => retry(o)}>
                          Retry
                        </Button>
                        <Button variant="text" size="sm" onClick={() => discard(o)}>
                          Delete
                        </Button>
                      </div>
                    ) : null}
                  </li>
                ))}
              </ol>
            </div>
            {q.isError && !q.isFetchNextPageError ? <StaleNotice onRetry={() => void q.refetch()} /> : null}
          </>
        )}
        <div ref={endRef} />
        {away && messages.length ? (
          <div className="pointer-events-none sticky bottom-40 z-10 flex justify-center lg:bottom-3">
            <Button
              size="sm"
              icon="arrow_downward"
              className="pointer-events-auto shadow-2xl"
              onClick={() => endRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' })}
            >
              Latest messages
            </Button>
          </div>
        ) : null}
      </div>
      <Composer channel={channel} onSend={send} disabled={Boolean(dm && !dm.active)} />
    </>
  );
}

/** The first of the last `count` messages from others (or the oldest one loaded, if it's further back). */
function firstUnread(messages: ChatMessage[], count: number, meId: string): string | null {
  const theirs = messages.filter((x) => x.author.id !== meId);
  return count && theirs.length ? theirs[Math.max(0, theirs.length - count)]!.id : null;
}

function MessageRow({
  m,
  divider,
  sending = false,
}: {
  m: ChatMessage;
  divider: boolean;
  sending?: boolean;
}) {
  return (
    <article
      className={['flex gap-3 py-3 lg:gap-4 lg:py-4', divider ? 'border-t border-outline-variant' : ''].join(
        ' ',
      )}
    >
      <span className="lg:hidden">
        <Avatar name={m.author.name} section={m.author.section} size={32} />
      </span>
      <span className="max-lg:hidden">
        <Avatar name={m.author.name} section={m.author.section} size={40} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-label-md text-on-surface-variant">
          <span className="text-label-lg text-on-surface">{m.author.name}</span>{' '}
          <span className="tabular">
            · {istTime(m.createdAt)} IST{sending ? ' · Sending…' : ''}
          </span>
        </p>
        {m.about ? (
          <Link
            to={m.about.link}
            className="mt-1 inline-flex items-center gap-1 text-label-md text-on-surface-variant underline underline-offset-4 hover:text-on-surface"
          >
            <Icon name="reply" size={16} />
            {m.about.label}
          </Link>
        ) : null}
        <p className="mt-0.5 text-body-lg break-words whitespace-pre-wrap text-on-surface">{m.text}</p>
      </div>
    </article>
  );
}

function Composer({
  channel,
  onSend,
  disabled,
}: {
  channel: ChannelSummary;
  onSend: (text: string) => void;
  disabled: boolean;
}) {
  const [text, setText] = useState('');
  const field = useRef<HTMLTextAreaElement>(null);
  const location = useLocation();
  const focusComposer = Boolean((location.state as { focusComposer?: boolean } | null)?.focusComposer);
  // Just started a conversation: put the cursor in the message box once the picker has closed
  // (the dialog hands focus back to its opener as it leaves).
  useEffect(() => {
    if (!focusComposer) return;
    const t = window.setTimeout(() => field.current?.focus(), 260);
    return () => window.clearTimeout(t);
  }, [focusComposer]);
  // Grows with what you type (up to max-h-40), so Shift+Enter lines stay visible.
  useLayoutEffect(() => {
    const el = field.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`;
  }, [text]);
  const id = useId();
  const place = channel.kind === 'dm' ? channel.name.split(' ')[0] : title(channel);
  const submit = () => {
    const t = text.trim();
    if (!t) return;
    setText('');
    onSend(t); // if it fails it stays in the list with Retry
  };
  return (
    <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-10 border-t border-outline-variant bg-surface lg:static lg:pb-gutter-md">
      <form
        className="page flex items-end gap-2 py-gutter-sm lg:gap-3 lg:px-0 lg:pt-gutter-md"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <label htmlFor={id} className="sr-only">
          Message {place}
        </label>
        <textarea
          ref={field}
          id={id}
          rows={1}
          value={text}
          disabled={disabled}
          maxLength={MESSAGE_MAX}
          autoComplete="off"
          placeholder={disabled ? 'This account is deactivated' : `Message ${place}…`}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submit();
            }
          }}
          className={[
            inputClass,
            'max-h-40 min-h-11 flex-1 resize-none py-2.5 text-body-lg lg:min-h-12',
          ].join(' ')}
        />
        <IconButton
          type="submit"
          icon="send"
          label="Send"
          disabled={disabled}
          className="size-11! shrink-0 rounded-sm! bg-primary! text-on-primary! hover:bg-primary/90! lg:hidden"
        />
        <Button type="submit" disabled={disabled} className="min-h-12 max-lg:hidden">
          Send
        </Button>
      </form>
    </div>
  );
}
