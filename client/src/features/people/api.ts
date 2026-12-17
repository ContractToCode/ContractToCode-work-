import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { RoleId } from '@hub/shared/roles.ts';
import type { Person, TempPasswordResult } from '@hub/shared/types.ts';
import { api } from '../../lib/api.ts';

export const peopleKey = ['people'] as const;

export interface PeopleData {
  people: Person[];
  assignableRoles: RoleId[];
}

export function usePeople() {
  return useQuery({ queryKey: peopleKey, queryFn: () => api<PeopleData>('/people') });
}

function useReplacePerson() {
  const qc = useQueryClient();
  return (person: Person) =>
    qc.setQueryData<PeopleData>(peopleKey, (d) =>
      d ? { ...d, people: d.people.map((p) => (p.id === person.id ? person : p)) } : d,
    );
}

export function useAddPerson() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { name: string; email: string; role: RoleId }) =>
      api<TempPasswordResult>('/people', { method: 'POST', body }),
    onSuccess: (res) => {
      qc.setQueryData<PeopleData>(peopleKey, (d) => (d ? { ...d, people: [...d.people, res.person] } : d));
      void qc.invalidateQueries({ queryKey: peopleKey });
    },
  });
}

export function usePersonAction() {
  const replace = useReplacePerson();
  return useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'reset-password' | 'deactivate' | 'reactivate' }) =>
      api<{ person: Person } & Partial<TempPasswordResult>>(`/people/${id}/${action}`, { method: 'POST' }),
    onSuccess: (res) => replace(res.person),
  });
}

export function useUpdatePerson() {
  const replace = useReplacePerson();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; name?: string; role?: RoleId }) =>
      api<{ person: Person }>(`/people/${id}`, { method: 'PATCH', body }),
    onSuccess: (res) => replace(res.person),
  });
}
