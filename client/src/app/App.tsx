import {
  Fragment,
  lazy,
  Suspense,
  useDeferredValue,
  useEffect,
  type ComponentType,
  type ReactNode,
} from 'react';
import {
  createBrowserRouter,
  Navigate,
  Outlet,
  RouterProvider,
  ScrollRestoration,
  Link,
  useParams,
} from 'react-router';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { LazyMotion, MotionConfig } from 'motion/react';
import {
  ACTIVE_SECTION_IDS,
  canManagePeople,
  canSeeDashboard,
  canSeeSection,
  type SectionId,
} from '@hub/shared/roles.ts';
import type { Me } from '@hub/shared/types.ts';
import { ApiError, setSignedOutHandler } from '../lib/api.ts';
import { clearSignedIn, useMe, useSignOutFailed } from '../lib/auth.ts';
import { firstScreenDone } from '../lib/first-screen.ts';
import { usePageTitle } from '../lib/hooks.ts';
import { useRealtime } from '../lib/realtime.ts';
import { Banner, OfflineBar, ErrorState, RowSkeleton } from '../components/Feedback.tsx';
import { LoginPage } from '../features/auth/LoginPage.tsx';
import { SetPasswordPage } from '../features/auth/SetPasswordPage.tsx';
import { dismissNotice, leaveCall, useCall } from '../features/calls/store.ts';
import { preloadGsap } from '../motion/moments.ts';
import { homeFor } from './nav.ts';

/**
 * A page's code, fetched when first needed. Once it's here the page shows straight away: the usual way goes
 * through a loading step that React then keeps on screen for 300 ms.
 */
function page<M>(load: () => Promise<M>) {
  let here: M | null = null;
  return {
    start: () => load().then((m) => void (here = m)),
    show: <P,>(pick: (m: M) => ComponentType<P>) =>
      lazy<ComponentType<P>>(() => {
        if (!here) return load().then((m) => ({ default: pick(m) }));
        const ready = { default: pick(here) };
        return { then: (done: (m: typeof ready) => void) => done(ready) } as Promise<typeof ready>;
      }),
  };
}

/** By the first part of the address. */
const pages = {
  people: page(() => import('../features/people/PeoplePage.tsx')),
  account: page(() => import('../features/account/AccountPage.tsx')),
  more: page(() => import('../features/account/MorePage.tsx')),
  'my-day': page(() => import('../features/my-day/MyDayPage.tsx')),
  dashboard: page(() => import('../features/dashboard/DashboardPage.tsx')),
  leads: page(() => import('../features/leads/LeadsPage.tsx')),
  tasks: page(() => import('../features/tasks/TasksPage.tsx')),
  calendar: page(() => import('../features/calendar/CalendarPage.tsx')),
  chat: page(() => import('../features/chat/ChatPage.tsx')),
  call: page(() => import('../features/calls/CallPage.tsx')),
  sections: page(() => import('../features/sections/SectionPage.tsx')),
  login: page(preloadGsap), // its entrance moment
};

const PeoplePage = pages.people.show((m) => m.PeoplePage);
const AccountPage = pages.account.show((m) => m.AccountPage);
const MorePage = pages.more.show((m) => m.MorePage);
const MyDayPage = pages['my-day'].show((m) => m.MyDayPage);
const DashboardPage = pages.dashboard.show((m) => m.DashboardPage);
const LeadsPage = pages.leads.show((m) => m.LeadsPage);
const LeadPage = lazy(() => import('../features/leads/LeadPage.tsx').then((m) => ({ default: m.LeadPage })));
const TasksPage = pages.tasks.show((m) => m.TasksPage);
const CalendarPage = pages.calendar.show((m) => m.CalendarPage);
const ChatPage = pages.chat.show((m) => m.ChatPage);
const CallPage = pages.call.show((m) => m.CallPage);
// Sounds, incoming calls and message pop-ups: after the first screen, like everything nobody sees straight away.
const Alerts = lazy(() =>
  firstScreenDone(queryClient)
    .then(() => import('../features/alerts/Alerts.tsx'))
    .then((m) => ({ default: m.Alerts })),
);
const CallDock = lazy(() => import('../features/calls/CallDock.tsx').then((m) => ({ default: m.CallDock })));
const SectionPage = pages.sections.show((m) => m.SectionPage);

/** /sections/:section — only sections that exist, and only ones the person may see. */
function SectionRoute({ me }: { me: Me }) {
  const { section } = useParams();
  const s = section as SectionId;
  if (!(ACTIVE_SECTION_IDS as string[]).includes(s) || !canSeeSection(me, s)) {
    return <Navigate to={`/sections/${me.section === 'founders' ? 'bde' : me.section}`} replace />;
  }
  return <SectionPage key={s} me={me} section={s} />;
}

// Dev-only gallery of screens awaiting the owner's approval. Never part of the production build.
const DesignPreview = import.meta.env.DEV
  ? lazy(() =>
      import('../features/design-preview/DesignPreview.tsx').then((m) => ({ default: m.DesignPreview })),
    )
  : null;

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (count, err) => !(err instanceof ApiError && err.status >= 400 && err.status < 500) && count < 2,
      refetchOnWindowFocus: true,
    },
  },
});

/** The animation code itself comes after the first screen. */
const motionFeatures = () =>
  firstScreenDone(queryClient)
    .then(() => import('../motion/features.ts'))
    .then((m) => m.domAnimation);

// Fetch this address's page and its data while we ask the server who you are, not after.
const here = window.location.pathname.split('/')[1] ?? '';
if (Object.hasOwn(pages, here)) void pages[here as keyof typeof pages].start().catch(() => undefined);
if (here === 'dashboard' || here === 'my-day') {
  void import('../features/updates/api.ts')
    .then((m) => m.warm(queryClient, here, window.location.search))
    .catch(() => undefined);
}

function FullPageLoading() {
  return (
    <div className="page py-section" aria-busy="true">
      <RowSkeleton rows={5} />
    </div>
  );
}

/** Loads `me`, sends signed-out people to /login and temporary-password people to /set-password. */
function Session({ children }: { children: (me: Me) => ReactNode }) {
  const me = useMe();
  // Knowing who you are and drawing the page are separate steps, so React can draw it in small slices.
  const known = useDeferredValue(Boolean(me.data));
  if (me.isPending || (me.data && !known)) return <FullPageLoading />;
  if (me.isError) {
    return (
      <div className="page py-section">
        <ErrorState message={me.error.message} onRetry={() => void me.refetch()} />
      </div>
    );
  }
  if (!me.data) return <Navigate to="/login" replace />;
  if (me.data.mustChangePassword) return <Navigate to="/set-password" replace />;
  // Keyed by person, so half-typed text can't carry over when someone else signs in from another tab.
  return <Fragment key={me.data.id}>{children(me.data)}</Fragment>;
}

function Root() {
  const qc = useQueryClient();
  const me = useMe();
  useRealtime(me.data && !me.data.mustChangePassword ? me.data.id : null);
  useEffect(() => {
    setSignedOutHandler(() => clearSignedIn(qc));
  }, [qc]);
  // Signed out (here, or by a founder): this browser's call ends too.
  const signedOut = !me.isPending && !me.isError && !me.data;
  useEffect(() => {
    if (!signedOut) return;
    leaveCall();
    dismissNotice(); // the next person on this browser shouldn't see it
  }, [signedOut]);
  const signOutFailed = useSignOutFailed();
  const inCall = useCall((s) => s.status !== 'idle');
  return (
    <>
      <ScrollRestoration />
      <OfflineBar />
      {signOutFailed && me.data ? (
        <div className="page py-gutter-md">
          <Banner tone="error">You’re still signed in. Check your connection, then sign out again.</Banner>
        </div>
      ) : null}
      <Suspense fallback={<FullPageLoading />}>
        <Outlet />
      </Suspense>
      {me.data && !me.data.mustChangePassword ? (
        <Suspense fallback={null}>
          <Alerts key={me.data.id} me={me.data} />
        </Suspense>
      ) : null}
      {inCall ? (
        <Suspense fallback={null}>
          <CallDock />
        </Suspense>
      ) : null}
    </>
  );
}

function NotFound() {
  usePageTitle('Page not found');
  return (
    <div className="page flex flex-col items-start gap-3 py-section">
      <h1 className="text-headline-lg">This page doesn’t exist</h1>
      <p className="text-body-lg text-on-surface-variant">
        The link may be old, or the page isn’t built yet.
      </p>
      <Link to="/" className="text-label-lg underline underline-offset-4">
        Go to Team Hub
      </Link>
    </div>
  );
}

const router = createBrowserRouter([
  {
    element: <Root />,
    children: [
      {
        path: '/login',
        Component: function LoginRoute() {
          const me = useMe();
          if (me.isPending) return <FullPageLoading />;
          if (me.data) return <Navigate to={me.data.mustChangePassword ? '/set-password' : '/'} replace />;
          return <LoginPage />;
        },
      },
      {
        path: '/set-password',
        Component: function SetPasswordRoute() {
          const me = useMe();
          if (me.isPending) return <FullPageLoading />;
          if (!me.data) return <Navigate to="/login" replace />;
          if (!me.data.mustChangePassword) return <Navigate to="/" replace />;
          return <SetPasswordPage me={me.data} />;
        },
      },
      { path: '/', element: <Session>{(me) => <Navigate to={homeFor(me.role)} replace />}</Session> },
      {
        path: '/people',
        element: (
          <Session>
            {(me) => (canManagePeople(me) ? <PeoplePage me={me} /> : <Navigate to="/" replace />)}
          </Session>
        ),
      },
      { path: '/account', element: <Session>{(me) => <AccountPage me={me} />}</Session> },
      { path: '/more', element: <Session>{(me) => <MorePage me={me} />}</Session> },
      { path: '/my-day', element: <Session>{(me) => <MyDayPage me={me} />}</Session> },
      {
        path: '/dashboard',
        element: (
          <Session>
            {(me) => (canSeeDashboard(me) ? <DashboardPage me={me} /> : <Navigate to="/" replace />)}
          </Session>
        ),
      },
      {
        path: '/sections',
        element: (
          <Session>
            {(me) => <Navigate to={`/sections/${me.section === 'founders' ? 'bde' : me.section}`} replace />}
          </Session>
        ),
      },
      { path: '/sections/:section', element: <Session>{(me) => <SectionRoute me={me} />}</Session> },
      { path: '/leads', element: <Session>{(me) => <LeadsPage me={me} />}</Session> },
      { path: '/leads/:id', element: <Session>{(me) => <LeadPage me={me} />}</Session> },
      { path: '/tasks', element: <Session>{(me) => <TasksPage me={me} />}</Session> },
      { path: '/calendar', element: <Session>{(me) => <CalendarPage me={me} />}</Session> },
      { path: '/chat', element: <Session>{(me) => <ChatPage me={me} />}</Session> },
      { path: '/chat/:id', element: <Session>{(me) => <ChatPage me={me} />}</Session> },
      { path: '/call/:id', element: <Session>{(me) => <CallPage me={me} />}</Session> },
      ...(DesignPreview ? [{ path: '/design-preview/*', element: <DesignPreview /> }] : []),
      { path: '*', element: <NotFound /> },
    ],
  },
]);

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <LazyMotion features={motionFeatures} strict>
        <MotionConfig reducedMotion="user">
          <RouterProvider router={router} />
        </MotionConfig>
      </LazyMotion>
    </QueryClientProvider>
  );
}
