import { useQuery } from '@tanstack/react-query';
import type { ActiveCall, CallUsage } from '@hub/shared/types.ts';
import { api } from '../../lib/api.ts';

const callsKey = ['calls'] as const;
export const activeCallsKey = [...callsKey, 'active'] as const;

/** Calls going on now that you may join. `enabled` is false until LiveKit is set up: then no call buttons show. */
export function useActiveCalls(enabled = true) {
  return useQuery({
    queryKey: activeCallsKey,
    queryFn: () => api<{ enabled: boolean; calls: ActiveCall[] }>('/calls'),
    enabled,
    staleTime: 15_000,
  });
}

/** Minutes used this month (founders only). */
export function useCallUsage(enabled: boolean) {
  return useQuery({
    queryKey: [...callsKey, 'usage'],
    queryFn: () => api<{ enabled: boolean; usage: CallUsage }>('/calls/usage'),
    enabled,
    staleTime: 60_000,
  });
}
