import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { createBrowserRouter, Navigate, Outlet, RouterProvider, Link } from 'react-router';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { LazyMotion, MotionConfig, domAnimation } from 'motion/react';
import { canManagePeople } from '@hub/shared/roles.ts';
import type { Me } from '@hub/shared/types.ts';
import { ApiError, setSignedOutHandler } from '../lib/api.ts';
import { clearSignedIn, useMe } from '../lib/auth.ts';
import { useRealtime } from '../lib/realtime.ts';
import { OfflineBar, ErrorState, RowSkeleton } from '../components/Feedback.tsx';
import { LoginPage } from '../features/auth/LoginPage.tsx';
import { SetPasswordPage } from '../features/auth/SetPasswordPage.tsx';
import { homeFor } from './nav.ts';

const PeoplePage = lazy(() =>
  import('../features/people/PeoplePage.tsx').then((m) => ({ default: m.PeoplePage })),
);
const AccountPage = lazy(() =>
  import('../features/account/AccountPage.tsx').then((m) => ({ default: m.AccountPage })),
);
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
  return (
    <>
      <OfflineBar />
      <Suspense fallback={<FullPageLoading />}>
        <Outlet />
      </Suspense>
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
