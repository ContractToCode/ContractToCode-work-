import { useEffect, useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { SectionId } from '@hub/shared/roles.ts';
import type {
  Dashboard,
  MyUpdate,
  NotificationItem,
  PostingGrid,
  Reply,
  SectionView,
} from '@hub/shared/types.ts';
import { api } from '../../lib/api.ts';

export const myUpdateKey = ['my-update'] as const;
export const dashboardKey = (date: string) => ['dashboard', date] as const;
export const gridKey = (date: string) => ['grid', date] as const;
export const sectionKey = (section: SectionId) => ['section', section] as const;
export const notificationsKey = ['notifications'] as const;

export interface Draft {
  /** The IST day the form was opened for. */
  date: string;
  done: string;
  next: string;
  blockers: string;
  metrics: Record<string, number>;
}

export function useMyUpdate() {
  return useQuery({
    queryKey: myUpdateKey,
    queryFn: () => api<{ update: MyUpdate }>('/updates/me/today').then((r) => r.update),
  });
}

export function useSaveUpdate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (draft: Draft) =>
      api<{ update: MyUpdate }>('/updates/me/today', { method: 'PUT', body: draft, keepalive: true }).then(
        (r) => r.update,
      ),
    // Keep the server's view (savedAt, status) but never overwrite what the person is typing: the page owns the text.
    onSuccess: (update) => qc.setQueryData(myUpdateKey, update),
  });
}

export function usePostUpdate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (date: string) =>
      api<{ update: MyUpdate }>('/updates/me/today/post', { method: 'POST', body: { date } }).then((r) => r.update),
    onSuccess: (update) => qc.setQueryData(myUpdateKey, update),
  });
}

export function useDashboard(date: string) {
  return useQuery({
    queryKey: dashboardKey(date),
    queryFn: () => api<{ dashboard: Dashboard }>(`/dashboard?date=${date}`).then((r) => r.dashboard),
    placeholderData: (prev) => prev,
  });
}

export function useGrid(date: string) {
  return useQuery({
    queryKey: gridKey(date),
    queryFn: () => api<{ grid: PostingGrid }>(`/dashboard/grid?date=${date}`).then((r) => r.grid),
    placeholderData: (prev) => prev,
  });
}

/** One section's day: today, or an earlier day when `date` is given. */
export function useSection(section: SectionId, date: string | null = null) {
  return useQuery({
    queryKey: [...sectionKey(section), date ?? 'today'],
    queryFn: () => api<{ section: SectionView }>(`/sections/${section}${date ? `?date=${date}` : ''}`).then((r) => r.section),
  });
}

export function useReply() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ updateId, text }: { updateId: string; text: string }) =>
      api<{ reply: Reply; ownerName: string }>(`/updates/${updateId}/replies`, {
        method: 'POST',
        body: { text },
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
      void qc.invalidateQueries({ queryKey: myUpdateKey });
    },
  });
}

export function useNotifications(enabled = true) {
  return useQuery({
    queryKey: notificationsKey,
    queryFn: () => api<{ notifications: NotificationItem[]; unread: number }>('/notifications'),
    enabled,
  });
}

/** Page a notification belongs to: "/my-day" or "/dashboard" (query string ignored). */
/** The nav page a notification belongs to: "/leads/abc" → "/leads", "/tasks?task=1" → "/tasks". */
const pageOf = (link: string) => '/' + (link.split('?')[0] ?? link).split('/')[1];

/** Unread notifications per page, for the nav counts. */
export function useUnreadByPage(enabled = true): Record<string, number> {
  const notes = useNotifications(enabled);
  const out: Record<string, number> = {};
  for (const n of notes.data?.notifications ?? []) if (!n.read) out[pageOf(n.link)] = (out[pageOf(n.link)] ?? 0) + 1;
  return out;
}

/**
 * Opening a page marks only the notifications that point to it as read — once per set, and never retried in a
 * loop if the request fails (it tries again only when new notifications arrive).
 */
export function useMarkSeenOn(page: '/my-day' | '/dashboard' | '/leads' | '/tasks') {
  const qc = useQueryClient();
  const notes = useNotifications();
  const key = (notes.data?.notifications ?? [])
    .filter((n) => !n.read && pageOf(n.link) === page)
    .map((n) => n.id)
    .join(',');
  const tried = useRef(new Set<string>());
  useEffect(() => {
    if (!key || tried.current.has(key)) return;
    tried.current.add(key);
    const ids = key.split(',');
    api('/notifications/read', { method: 'POST', body: { ids } }).then(
      async () => {
        // A refresh already on its way still says "unread"; stop it from putting the count back, then refetch.
        await qc.cancelQueries({ queryKey: notificationsKey });
        qc.setQueryData<{ notifications: NotificationItem[]; unread: number }>(notificationsKey, (old) =>
          old
            ? {
                notifications: old.notifications.map((n) => (ids.includes(n.id) ? { ...n, read: true } : n)),
                unread: Math.max(0, old.unread - ids.length),
              }
            : old,
        );
        void qc.invalidateQueries({ queryKey: notificationsKey });
      },
      () => undefined, // stays unread; shown again by the nav count
    );
  }, [key, qc]);
}
