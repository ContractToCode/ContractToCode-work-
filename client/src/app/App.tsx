import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { createBrowserRouter, Navigate, Outlet, RouterProvider, Link, useParams } from 'react-router';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { LazyMotion, MotionConfig, domAnimation } from 'motion/react';
import {
  ACTIVE_SECTION_IDS,
  canManagePeople,
  canSeeDashboard,
  canSeeSection,
  type SectionId,
} from '@hub/shared/roles.ts';
import type { Me } from '@hub/shared/types.ts';
import { ApiError, setSignedOutHandler } from '../lib/api.ts';
import { clearSignedIn, useMe } from '../lib/auth.ts';
import { useRealtime } from '../lib/realtime.ts';
import { OfflineBar, ErrorState, RowSkeleton } from '../components/Feedback.tsx';
import { LoginPage } from '../features/auth/LoginPage.tsx';
import { SetPasswordPage } from '../features/auth/SetPasswordPage.tsx';
import { dismissNotice, leaveCall, useCall } from '../features/calls/store.ts';
import { homeFor } from './nav.ts';

const PeoplePage = lazy(() =>
  import('../features/people/PeoplePage.tsx').then((m) => ({ default: m.PeoplePage })),
);
const AccountPage = lazy(() =>
  import('../features/account/AccountPage.tsx').then((m) => ({ default: m.AccountPage })),
);
const MorePage = lazy(() =>
  import('../features/account/MorePage.tsx').then((m) => ({ default: m.MorePage })),
);
const MyDayPage = lazy(() =>
  import('../features/my-day/MyDayPage.tsx').then((m) => ({ default: m.MyDayPage })),
);
const DashboardPage = lazy(() =>
  import('../features/dashboard/DashboardPage.tsx').then((m) => ({ default: m.DashboardPage })),
);
const LeadsPage = lazy(() =>
  import('../features/leads/LeadsPage.tsx').then((m) => ({ default: m.LeadsPage })),
);
const LeadPage = lazy(() => import('../features/leads/LeadPage.tsx').then((m) => ({ default: m.LeadPage })));
const TasksPage = lazy(() =>
  import('../features/tasks/TasksPage.tsx').then((m) => ({ default: m.TasksPage })),
);
const CalendarPage = lazy(() =>
  import('../features/calendar/CalendarPage.tsx').then((m) => ({ default: m.CalendarPage })),
);
const ChatPage = lazy(() => import('../features/chat/ChatPage.tsx').then((m) => ({ default: m.ChatPage })));
const CallPage = lazy(() => import('../features/calls/CallPage.tsx').then((m) => ({ default: m.CallPage })));
const CallDock = lazy(() => import('../features/calls/CallDock.tsx').then((m) => ({ default: m.CallDock })));
const SectionPage = lazy(() =>
  import('../features/sections/SectionPage.tsx').then((m) => ({ default: m.SectionPage })),
);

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
  if (me.isPending) return <FullPageLoading />;
  if (me.isError) {
    return (
      <div className="page py-section">
        <ErrorState message={me.error.message} onRetry={() => void me.refetch()} />
      </div>
    );
  }
  if (!me.data) return <Navigate to="/login" replace />;
  if (me.data.mustChangePassword) return <Navigate to="/set-password" replace />;
  return <>{children(me.data)}</>;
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
  const inCall = useCall((s) => s.status !== 'idle');
  return (
    <>
      <OfflineBar />
      <Suspense fallback={<FullPageLoading />}>
        <Outlet />
      </Suspense>
      {inCall ? (
        <Suspense fallback={null}>
          <CallDock />
        </Suspense>
      ) : null}
    </>
  );
}

function NotFound() {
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
      <LazyMotion features={domAnimation} strict>
        <MotionConfig reducedMotion="user">
          <RouterProvider router={router} />
        </MotionConfig>
      </LazyMotion>
    </QueryClientProvider>
  );
}
