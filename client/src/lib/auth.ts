import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { Me } from '@hub/shared/types.ts';
import { ApiError, api, setCsrfToken } from './api.ts';

export const meKey = ['me'] as const;

async function fetchMe(): Promise<Me | null> {
  try {
    const { me } = await api<{ me: Me }>('/auth/me');
    setCsrfToken(me.csrfToken);
    return me;
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return null;
    throw err;
  }
}

export function useMe() {
  return useQuery({ queryKey: meKey, queryFn: fetchMe, staleTime: 5 * 60_000 });
}

/** Store a fresh `me` from any auth response (login, setup, set-password). */
export function useSetMe() {
  const qc = useQueryClient();
  return (me: Me | null) => {
    if (me) setCsrfToken(me.csrfToken);
    else setCsrfToken('');
    // A refetch started with the old cookie (e.g. after our own password change) must not overwrite this.
    void qc.cancelQueries({ queryKey: meKey });
    qc.setQueryData(meKey, me);
  };
}

/** Signed out (by us or by the server): forget the user and everything loaded for them. */
export function clearSignedIn(qc: QueryClient) {
  setCsrfToken('');
  void qc.cancelQueries({ queryKey: meKey });
  qc.setQueryData(meKey, null);
  qc.removeQueries({ predicate: (q) => q.queryKey[0] !== meKey[0] });
}

export function useSignOut() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api('/auth/logout', { method: 'POST' }),
    onSettled: () => clearSignedIn(qc),
  });
}

export function useSetupStatus() {
  return useQuery({
    queryKey: ['setup-status'],
    queryFn: () => api<{ needsSetup: boolean; setupEnabled: boolean }>('/auth/setup-status'),
    staleTime: Infinity,
  });
}
