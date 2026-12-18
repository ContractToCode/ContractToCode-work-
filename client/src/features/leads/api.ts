import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CloseDealInput, CreateLeadInput } from '@hub/shared/schemas.ts';
import type { LeadCounts, LeadDetail, LeadSummary, PersonRef } from '@hub/shared/types.ts';
import type { LeadStatus, LeadView } from '@hub/shared/work.ts';
import { api } from '../../lib/api.ts';

export const leadsKey = ['leads'] as const;

export function useLeads(view: LeadView) {
  return useQuery({
    queryKey: [...leadsKey, 'list', view],
    queryFn: () => api<{ leads: LeadSummary[]; counts: LeadCounts }>(`/leads?view=${view}`),
    placeholderData: (prev) => prev,
  });
}

export function useLead(id: string) {
  return useQuery({ queryKey: [...leadsKey, 'one', id], queryFn: () => api<{ lead: LeadDetail }>(`/leads/${id}`) });
}

export function useDevelopers(enabled: boolean) {
  return useQuery({
    queryKey: [...leadsKey, 'developers'],
    queryFn: () => api<{ developers: PersonRef[] }>('/leads/developers'),
    enabled,
    staleTime: 60_000,
  });
}

/** Every lead change refetches lists and the open lead (small data, keeps counts right). */
function useLeadMutation<V>(fn: (v: V) => Promise<unknown>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => void qc.invalidateQueries({ queryKey: leadsKey }) });
}

export const useAddLead = () =>
  useLeadMutation((body: CreateLeadInput) => api<{ lead: LeadSummary }>('/leads', { method: 'POST', body }));
export const useCloseDeal = () =>
  useLeadMutation(({ id, ...body }: CloseDealInput & { id: string }) => api(`/leads/${id}/close`, { method: 'POST', body }));
export const useLeadStatus = () =>
  useLeadMutation(({ id, status }: { id: string; status: LeadStatus }) =>
    api(`/leads/${id}/status`, { method: 'POST', body: { status } }),
  );
export const useLeadDeveloper = () =>
  useLeadMutation(({ id, developerId }: { id: string; developerId: string }) =>
    api(`/leads/${id}/developer`, { method: 'POST', body: { developerId } }),
  );
export const useEditLead = () =>
  useLeadMutation(({ id, ...body }: { id: string } & Partial<Record<'company' | 'contact' | 'phone' | 'email' | 'note', string>> & { nextFollowUp?: string | null }) =>
    api(`/leads/${id}`, { method: 'PATCH', body }),
  );
