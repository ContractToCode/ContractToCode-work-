import type { ReactNode } from 'react';
import { Link, NavLink } from 'react-router';
import { m } from 'motion/react';
import { ROLES, type SectionId } from '@hub/shared/roles.ts';
import type { Me } from '@hub/shared/types.ts';
import { Avatar } from '../components/Identity.tsx';
import { Icon } from '../components/Icon.tsx';
import { useSignOut } from '../lib/auth.ts';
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

interface AppFrameProps {
  me: Me;
  tone: Tone;
  /** Hero height: 'compact' (People, Tasks, Chat) or 'roomy' (Dashboard, My day, Sections) — as in the screens. */
  heroSize?: 'compact' | 'roomy';
  /** Design-preview only: show the planned navigation, including screens not built yet. */
  plannedNav?: boolean;
  /** Hero band content (chips, H1, actions) — sits on the tone colour. */
  hero: ReactNode;
  children: ReactNode;
}

export function AppFrame({
  me,
  tone,
  hero,
  children,
  heroSize = 'compact',
  plannedNav = false,
}: AppFrameProps) {
  const tabs = pick(MOBILE_TABS, me, plannedNav);
  const showTabs = tabs.length >= 2;
  return (
    <div className="flex min-h-dvh flex-col bg-surface">
      <a
        href="#main"
        className="sr-only z-50 rounded-sm bg-surface px-4 py-2 text-label-lg text-on-surface focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Skip to content
      </a>
      <div className={[toneBg[tone], tone === 'bde' ? '' : 'on-dark'].join(' ')}>
        <TopBar me={me} tone={tone} plannedNav={plannedNav} />
        <section
          className={[
            'page flex flex-wrap items-end justify-between gap-gutter-md py-gutter-lg',
            heroSize === 'roomy' ? 'lg:py-gutter-xl' : '',
          ].join(' ')}
        >
          {hero}
        </section>
      </div>
      <m.main
        id="main"
        tabIndex={-1}
        className={[
          'page flex-1 py-gutter-lg outline-none lg:py-gutter-xl',
          showTabs ? 'pb-24 lg:pb-gutter-xl' : '',
        ].join(' ')}
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0, transition: { duration: 0.2, ease: [0.2, 0, 0, 1] } }}
      >
        {children}
      </m.main>
      {showTabs ? <BottomBar me={me} plannedNav={plannedNav} /> : null}
    </div>
  );
}

const pick = (items: NavItem[], me: Me, planned: boolean) =>
  planned ? items.filter((i) => i.roles(me.role)) : visible(items, me.role);

function TopBar({ me, tone, plannedNav }: { me: Me; tone: Tone; plannedNav: boolean }) {
  const signOut = useSignOut();
  const items = pick(DESKTOP_NAV, me, plannedNav);
  const border = tone === 'founders' ? 'border-on-surface-variant/30' : 'border-black/10';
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
                {item.label}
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
          <Icon name={t.icon} size={24} />
          {t.label}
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
