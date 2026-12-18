import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Link, NavLink } from 'react-router';
import { m } from 'motion/react';
import { ROLES, type SectionId } from '@hub/shared/roles.ts';
import type { Me } from '@hub/shared/types.ts';
import { Avatar } from '../components/Identity.tsx';
import { Icon } from '../components/Icon.tsx';
import { useSignOut } from '../lib/auth.ts';
import { usePageTitle } from '../lib/hooks.ts';
import { useUnreadByPage } from '../features/updates/api.ts';
import { useChatUnread } from '../features/chat/api.ts';
import { useActiveCalls } from '../features/calls/api.ts';
import { CallNotice, JoinBar, useJoinable } from '../features/calls/JoinBar.tsx';
import { DESKTOP_NAV, MOBILE_TABS, visible, type NavItem } from './nav.ts';

/** Hero / top-bar colour. Founders = near-black, sections take their own colour (from the screens). */
export type Tone = SectionId;

const toneBg: Record<Tone, string> = {
  founders: 'bg-founders text-on-founders',
  bde: 'bg-bde text-on-bde',
  developers: 'bg-developers text-on-developers',
};
const inactiveLink: Record<Tone, string> = {
  founders: 'text-outline hover:text-on-founders',
  bde: 'text-on-bde hover:bg-white/25',
  developers: 'text-on-developers hover:bg-white/15',
};

/** The first page after opening the Hub shows at once; only moving between pages is animated. */
let opened = false;

interface AppFrameProps {
  me: Me;
  /** Name of the page for the browser tab. */
  title: string;
  tone: Tone;
  /** Hero height: 'compact' (People, Tasks, Chat) or 'roomy' (Dashboard, My day, Sections) — as in the screens. */
  heroSize?: 'compact' | 'roomy';
  /** Phone layout uses a plain white header (My day, screen 9); the tone colour starts at desktop width. */
  plainOnMobile?: boolean;
  /** Design-preview only: show the planned navigation, including screens not built yet. */
  plannedNav?: boolean;
  /** Hero band content (chips, H1, actions) — sits on the tone colour. */
  hero: ReactNode;
  /** Full-width strip at the top of the content (My day numbers). */
  band?: ReactNode;
  /** Calendar (screens 9 and 13): the hero band shows on phones only, and the content spans the full width. */
  heroMobileOnly?: boolean;
  bleed?: boolean;
  /** Channel whose call this page already offers on desktop (the chat header): no second Join button there. */
  joinsCall?: string;
  children: ReactNode;
}

export function AppFrame({
  me,
  title,
  tone,
  hero,
  children,
  band,
  heroSize = 'compact',
  plainOnMobile = false,
  plannedNav = false,
  heroMobileOnly = false,
  bleed = false,
  joinsCall,
}: AppFrameProps) {
  const { call, more } = useJoinable(me, !plannedNav);
  const barOnPhoneOnly = call !== null && call.channelId === joinsCall;
  const tabs = pick(MOBILE_TABS, me, plannedNav);
  const showTabs = tabs.length >= 2;
  const [animate] = useState(() => opened);
  usePageTitle(title);
  const main = useRef<HTMLElement>(null);
  useEffect(() => {
    // The link you pressed went away with the last page: carry on from the new page's content, not from nowhere.
    if (opened && document.activeElement === document.body) main.current?.focus({ preventScroll: true });
    opened = true;
  }, []);
  return (
    <div
      className="flex min-h-dvh flex-col bg-surface"
      style={{ '--call-bar': call && !barOnPhoneOnly ? '3.25rem' : '0px' } as CSSProperties}
    >
      <a
        href="#main"
        className="sr-only z-50 rounded-sm bg-surface px-4 py-2 text-label-lg text-on-surface focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Skip to content
      </a>
      {call ? <JoinBar call={call} more={more} phoneOnly={barOnPhoneOnly} /> : null}
      <CallNotice />
      <div
        className={[
          toneBg[tone],
          tone === 'bde' ? '' : 'on-dark',
          plainOnMobile
            ? 'plain-mobile max-lg:border-b max-lg:border-outline-variant max-lg:bg-surface max-lg:text-on-surface'
            : '',
        ].join(' ')}
      >
        {/* Screen 9: the phone My day has no top bar — the bottom bar carries navigation. */}
        <div className={plainOnMobile ? 'max-lg:hidden' : undefined}>
          <TopBar me={me} tone={tone} plannedNav={plannedNav} plain={plainOnMobile} />
        </div>
        <section
          className={[
            'page flex flex-wrap items-end justify-between gap-gutter-md py-gutter-lg',
            heroSize === 'roomy' ? 'lg:py-gutter-xl' : '',
            plainOnMobile ? 'max-lg:pt-gutter-md max-lg:pb-gutter-md' : '',
            heroMobileOnly ? 'lg:hidden' : '',
          ].join(' ')}
        >
          {hero}
        </section>
      </div>
      <m.main
        id="main"
        ref={main}
        tabIndex={-1}
        className={['flex-1 outline-none', showTabs ? 'pb-16 lg:pb-0' : ''].join(' ')}
        initial={animate ? { opacity: 0, y: 6 } : false}
        animate={{ opacity: 1, y: 0, transition: { duration: 0.2, ease: [0.2, 0, 0, 1] } }}
      >
        {band}
        {bleed ? children : <div className="page py-gutter-lg lg:py-gutter-xl">{children}</div>}
      </m.main>
      {showTabs ? <BottomBar me={me} plannedNav={plannedNav} /> : null}
    </div>
  );
}

/** Unread counts per nav page: notifications (replies, tasks, clients) plus chat messages. */
function useNavUnread(enabled: boolean): Record<string, number> {
  const byPage = useUnreadByPage(enabled);
  const chat = useChatUnread(enabled);
  return chat ? { ...byPage, '/chat': chat } : byPage;
}

const pick = (items: NavItem[], me: Me, planned: boolean) =>
  planned ? items.filter((i) => i.roles(me.role)) : visible(items, me.role);

/** Is a call you can join going on? (The green dot on Chat.) */
const useLiveCall = (enabled: boolean) => Boolean(useActiveCalls(enabled).data?.calls.length);

/** Screen-reader words for an unread count on a nav item. */
function unreadWords(page: string, count: number): string {
  const [one, many] =
    page === '/tasks'
      ? ['task', 'tasks']
      : page === '/leads'
        ? ['client', 'clients']
        : page === '/chat'
          ? ['message', 'messages']
          : ['reply', 'replies'];
  return ` (${count} new ${count === 1 ? one : many})`;
}

/** Unread notifications on a nav item (replies, tasks, clients). A number plus words for screen readers. */
function Unread({ count, page }: { count: number | undefined; page: string }) {
  if (!count) return null;
  return (
    <>
      <span
        aria-hidden="true"
        className="ml-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-blocker px-1.5 text-label-md text-on-blocker tabular"
      >
        {count}
      </span>
      <span className="sr-only">{unreadWords(page, count)}</span>
    </>
  );
}

function TopBar({
  me,
  tone,
  plannedNav,
  plain,
}: {
  me: Me;
  tone: Tone;
  plannedNav: boolean;
  plain: boolean;
}) {
  const signOut = useSignOut();
  const unread = useNavUnread(!plannedNav);
  const live = useLiveCall(!plannedNav);
  const items = pick(DESKTOP_NAV, me, plannedNav);
  const border = [
    tone === 'founders' ? 'border-on-surface-variant/30' : 'border-black/10',
    plain ? 'max-lg:border-outline-variant' : '',
  ].join(' ');
  return (
    <header className={['border-b', border].join(' ')}>
      <div className="page flex h-16 items-center justify-between gap-gutter-md">
        <div className="flex min-w-0 items-center gap-gutter-xl">
          <Link to="/" className="text-title-md tracking-tight whitespace-nowrap">
            ContractToCode
          </Link>
          <nav aria-label="Main" className="hidden items-center gap-1 lg:flex">
            {items.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  [
                    'rounded-sm px-3 py-1.5 text-label-lg transition-colors duration-100',
                    isActive ? 'bg-surface text-on-surface' : inactiveLink[tone],
                  ].join(' ')
                }
              >
                {live && item.to === '/chat' ? (
                  <span
                    aria-hidden="true"
                    className="mr-2 inline-block size-2 rounded-full bg-online ring-2 ring-surface"
                  />
                ) : null}
                {item.label}
                {live && item.to === '/chat' ? <span className="sr-only">, a call is live</span> : null}
                <Unread count={unread[item.to]} page={item.to} />
              </NavLink>
            ))}
          </nav>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to="/account"
            className="flex items-center gap-2.5 rounded-sm py-1 pr-1 pl-1 hover:bg-white/10"
          >
            <span className="sr-only">Your account: </span>
            <span className="rounded-full bg-surface p-0.5">
              <Avatar name={me.name} section={me.section} size={32} />
            </span>
            <span className="sr-only max-w-40 truncate text-label-lg sm:not-sr-only">{me.name}</span>
          </Link>
          <button
            type="button"
            onClick={() => signOut.mutate()}
            aria-label="Sign out"
            title="Sign out"
            className={[
              'hidden size-10 items-center justify-center rounded-sm lg:inline-flex',
              inactiveLink[tone],
            ].join(' ')}
          >
            <Icon name="logout" size={20} />
          </button>
        </div>
      </div>
    </header>
  );
}

function BottomBar({ me, plannedNav }: { me: Me; plannedNav: boolean }) {
  const tabs = pick(MOBILE_TABS, me, plannedNav);
  const unread = useNavUnread(!plannedNav);
  const live = useLiveCall(!plannedNav);
  return (
    <nav
      aria-label="Main"
      className="safe-bottom fixed inset-x-0 bottom-0 z-20 grid border-t border-outline-variant bg-surface lg:hidden"
      style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}
    >
      {tabs.map((t) => (
        <NavLink
          key={t.to}
          to={t.to}
          className={({ isActive }) =>
            [
              'flex min-h-16 flex-col items-center justify-center gap-1 border-t-2 text-label-md',
              isActive
                ? 'border-primary font-semibold text-on-surface'
                : 'border-transparent text-on-surface-variant',
            ].join(' ')
          }
        >
          <span className="relative">
            <Icon name={t.icon} size={24} />
            {live && t.to === '/chat' ? (
              <span
                aria-hidden="true"
                className="absolute -bottom-0.5 -left-1.5 size-2.5 rounded-full bg-online ring-2 ring-surface"
              />
            ) : null}
            {unread[t.to] ? (
              <span
                aria-hidden="true"
                className="absolute -top-1 -right-2.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-blocker px-1 text-[13px] leading-none text-on-blocker tabular"
              >
                {unread[t.to]}
              </span>
            ) : null}
          </span>
          <span>
            {t.label}
            {live && t.to === '/chat' ? <span className="sr-only">, a call is live</span> : null}
            {unread[t.to] ? <span className="sr-only">{unreadWords(t.to, unread[t.to]!)}</span> : null}
          </span>
        </NavLink>
      ))}
    </nav>
  );
}

/** Small chip on the hero ("Founders", "BDE · Priya Nair"). */
export function HeroChip({ children, tone }: { children: ReactNode; tone: Tone }) {
  return (
    <span
      className={[
        'inline-flex items-center rounded-sm px-2.5 py-0.5 text-label-md',
        tone === 'bde' ? 'bg-surface text-on-surface' : 'bg-white/15',
      ].join(' ')}
    >
      {children}
    </span>
  );
}

export const roleLabel = (me: Pick<Me, 'role'>) => ROLES[me.role].label;
