import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { EventInput } from '@hub/shared/schemas.ts';
import type { CalendarEvent, CalendarMarker, PersonRef } from '@hub/shared/types.ts';
import { api } from '../../lib/api.ts';

export const eventsKey = ['events'] as const;

export function useEvents(from: string, to: string) {
  return useQuery({
    queryKey: [...eventsKey, from, to],
    queryFn: () => api<{ events: CalendarEvent[]; markers: CalendarMarker[] }>(`/events?from=${from}&to=${to}`),
    placeholderData: (prev) => prev,
  });
}

export function usePeopleToInvite(enabled: boolean) {
  return useQuery({
    queryKey: [...eventsKey, 'people'],
    queryFn: () => api<{ people: PersonRef[] }>('/events/people'),
    enabled,
    staleTime: 60_000,
  });
}

function useEventMutation<V>(fn: (v: V) => Promise<unknown>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => void qc.invalidateQueries({ queryKey: eventsKey }) });
}

export const useSaveEvent = () =>
  useEventMutation(({ id, ...body }: EventInput & { id?: string }) =>
    api<{ event: CalendarEvent }>(id ? `/events/${id}` : '/events', { method: id ? 'PATCH' : 'POST', body }),
  );
export const useDeleteEvent = () => useEventMutation((id: string) => api(`/events/${id}`, { method: 'DELETE' }));
