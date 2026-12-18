import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CreateTaskInput } from '@hub/shared/schemas.ts';
import type { PersonRef, TaskItem } from '@hub/shared/types.ts';
import type { TaskPriority, TaskStatus } from '@hub/shared/work.ts';
import { api } from '../../lib/api.ts';

export const tasksKey = ['tasks'] as const;
type TasksData = { tasks: TaskItem[] };

export function useTasks() {
  return useQuery({ queryKey: [...tasksKey, 'board'], queryFn: () => api<TasksData>('/tasks') });
}

export function useTaskOptions() {
  return useQuery({
    queryKey: [...tasksKey, 'options'],
    queryFn: () => api<{ assignees: PersonRef[]; clients: { id: string; company: string }[] }>('/tasks/options'),
    staleTime: 60_000,
  });
}

function useTaskMutation<V>(fn: (v: V) => Promise<unknown>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: tasksKey });
      void qc.invalidateQueries({ queryKey: ['events'] }); // deadlines on the calendar
    },
  });
}

export const useCreateTask = () =>
  useTaskMutation((body: CreateTaskInput) => api<{ task: TaskItem }>('/tasks', { method: 'POST', body }));

export interface TaskPatch {
  title?: string;
  notes?: string;
  assigneeId?: string;
  clientId?: string | null;
  priority?: TaskPriority;
  dueDate?: string | null;
  blocked?: boolean;
}
export const useUpdateTask = () =>
  useTaskMutation(({ id, ...body }: TaskPatch & { id: string }) => api<{ task: TaskItem }>(`/tasks/${id}`, { method: 'PATCH', body }));
export const useDeleteTask = () => useTaskMutation((id: string) => api(`/tasks/${id}`, { method: 'DELETE' }));

/** Drag and drop, applied on screen at once and confirmed by the server. */
export function useMoveTask() {
  const qc = useQueryClient();
  const key = [...tasksKey, 'board'];
  return useMutation({
    mutationFn: (v: { id: string; status: TaskStatus; beforeId: string | null; afterId: string | null; order: number }) =>
      api<{ task: TaskItem }>(`/tasks/${v.id}/move`, {
        method: 'POST',
        body: { status: v.status, beforeId: v.beforeId, afterId: v.afterId },
      }),
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<TasksData>(key);
      qc.setQueryData<TasksData>(key, (d) =>
        d
          ? {
              tasks: d.tasks
                .map((t) => (t.id === v.id ? { ...t, status: v.status, order: v.order } : t))
                .sort((a, b) => a.order - b.order),
            }
          : d,
      );
      return { prev };
    },
    onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(key, ctx.prev),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: tasksKey });
      void qc.invalidateQueries({ queryKey: ['events'] });
    },
  });
}
