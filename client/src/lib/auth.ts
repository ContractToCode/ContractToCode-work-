import {
  useMutation,
  useMutationState,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import type { Me } from '@hub/shared/types.ts';
import { ApiError, api, setCsrfToken } from './api.ts';

export const meKey = ['me'] as const;
const signOutKey = ['sign-out'] as const;

/** Someone else signed in, or nobody is any more: nothing loaded for the last person may stay on this browser. */
function forgetOthers(qc: QueryClient, next: Me | null) {
  const last = qc.getQueryData<Me | null>(meKey);
  if (last === undefined || (last && last.id === next?.id)) return; // the first answer, or the same person
  qc.removeQueries({ predicate: (q) => q.queryKey[0] !== meKey[0] });
}

/** With `signal`, an answer that comes too late (someone has signed in or out since) is dropped without effect. */
async function fetchMe({
  client,
  signal,
}: {
  client: QueryClient;
  signal?: AbortSignal;
}): Promise<Me | null> {
  try {
    const { me } = await api<{ me: Me }>('/auth/me', signal ? { signal } : {});
    signal?.throwIfAborted();
    setCsrfToken(me.csrfToken);
    forgetOthers(client, me);
    return me;
  } catch (err) {
    signal?.throwIfAborted();
    if (err instanceof ApiError && err.status === 401) {
      forgetOthers(client, null);
      return null;
    }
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
    forgetOthers(qc, me);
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
    mutationKey: signOutKey,
    mutationFn: async () => {
      const signOut = () => api('/auth/logout', { method: 'POST' });
      try {
        await signOut();
      } catch (err) {
        if (!(err instanceof ApiError)) throw err;
        if (err.status === 401) return; // already signed out
        if (err.code !== 'CSRF') throw err;
        // This tab is older than the browser's current sign-in: catch up, then sign that one out.
        if (await fetchMe({ client: qc })) await signOut();
      }
    },
    // Only when it really happened: a sign-in screen over a live session would let the next person in.
    onSuccess: () => clearSignedIn(qc),
  });
}

/** True while the last attempt to sign out has failed. */
export function useSignOutFailed(): boolean {
  const tries = useMutationState({ filters: { mutationKey: signOutKey }, select: (m) => m.state.status });
  return tries.at(-1) === 'error';
}

export function useSetupStatus() {
  return useQuery({
    queryKey: ['setup-status'],
    queryFn: () => api<{ needsSetup: boolean; setupEnabled: boolean }>('/auth/setup-status'),
    staleTime: Infinity,
  });
}
