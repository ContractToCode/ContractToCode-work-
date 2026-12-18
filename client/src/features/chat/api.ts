import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from '@tanstack/react-query';
import type { ChannelSummary, ChatMessage, ChatPerson } from '@hub/shared/types.ts';
import { api } from '../../lib/api.ts';

export const chatKey = ['chat'] as const;
const channelsKey = [...chatKey, 'channels'] as const;
const messagesKey = (id: string) => [...chatKey, 'messages', id] as const;

interface Page {
  messages: ChatMessage[];
  more: boolean;
}

export function useChannels(enabled = true) {
  return useQuery({
    queryKey: channelsKey,
    queryFn: () => api<{ channels: ChannelSummary[] }>('/chat'),
    enabled,
    staleTime: 15_000,
  });
}

/** Total unread across channels, for the Chat tab. */
export function useChatUnread(enabled = true): number {
  const q = useChannels(enabled);
  return (q.data?.channels ?? []).reduce((n, c) => n + c.unread, 0);
}

/** A live event about one channel: refresh the list, and that channel's history only if a message arrived in it. */
export const chatKeysFor = (event: 'message' | 'read' | 'presence', channelId: string) =>
  event === 'message'
    ? [channelsKey, messagesKey(channelId)]
    : event === 'presence'
      ? [channelsKey, [...chatKey, 'people']]
      : [channelsKey];

/** Newest page first; older pages load on demand ("Load older messages"). */
export function useMessages(channelId: string) {
  return useInfiniteQuery({
    queryKey: messagesKey(channelId),
    queryFn: ({ pageParam }) =>
      api<Page>(`/chat/${channelId}/messages${pageParam ? `?before=${pageParam}` : ''}`),
    initialPageParam: '',
    getNextPageParam: (last) => (last.more ? (last.messages[0]?.id ?? undefined) : undefined),
  });
}

/** Messages oldest → newest across loaded pages. */
export const flatten = (data: InfiniteData<Page> | undefined): ChatMessage[] =>
  data ? [...data.pages].reverse().flatMap((p) => p.messages) : [];

/**
 * Messages you sent that the server hasn't confirmed. Kept apart from the history, so a refresh can't drop them
 * and a failed one stays visible (with Retry) even if you switch channel or send more in the meantime.
 */
export interface Outgoing {
  clientId: string;
  text: string;
  createdAt: string;
  /** Set when sending failed: what went wrong. */
  error: string | null;
}
const outboxKey = (id: string) => ['chat-outbox', id] as const;

export function useOutbox(channelId: string): Outgoing[] {
  const q = useQuery<Outgoing[]>({
    queryKey: outboxKey(channelId),
    queryFn: () => [],
    enabled: false, // local only, never fetched
    initialData: [],
    staleTime: Infinity,
    gcTime: Infinity,
  });
  return q.data;
}

export function useSend(channelId: string) {
  const qc = useQueryClient();
  const setOutbox = (fn: (old: Outgoing[]) => Outgoing[]) =>
    qc.setQueryData<Outgoing[]>(outboxKey(channelId), (old) => fn(old ?? []));
  // Callbacks live on the mutation itself (not on mutate()), so they run for every message, even after you leave.
  const { mutate } = useMutation({
    scope: { id: `chat-${channelId}` }, // one at a time, so messages arrive in the order you sent them
    mutationFn: ({ text, clientId }: { text: string; clientId: string }) =>
      api<{ message: ChatMessage }>(`/chat/${channelId}/messages`, {
        method: 'POST',
        body: { text, clientId },
      }),
    onMutate: ({ text, clientId }) => {
      const item: Outgoing = { clientId, text, createdAt: new Date().toISOString(), error: null };
      setOutbox((old) =>
        old.some((o) => o.clientId === clientId)
          ? old.map((o) => (o.clientId === clientId ? item : o))
          : [...old, item],
      );
    },
    onSuccess: async ({ message }, { clientId }) => {
      // A history request already on its way may not include this message; don't let it overwrite the result.
      await qc.cancelQueries({ queryKey: messagesKey(channelId) });
      const loaded = qc.setQueryData<InfiniteData<Page>>(messagesKey(channelId), (old) =>
        old && !old.pages.some((p) => p.messages.some((m) => m.id === message.id))
          ? {
              ...old,
              pages: old.pages.map((p, i) => (i === 0 ? { ...p, messages: [...p.messages, message] } : p)),
            }
          : old,
      );
      setOutbox((old) => old.filter((o) => o.clientId !== clientId));
      if (!loaded) void qc.invalidateQueries({ queryKey: messagesKey(channelId) });
      void qc.invalidateQueries({ queryKey: channelsKey });
    },
    onError: (err, { clientId }) =>
      setOutbox((old) => old.map((o) => (o.clientId === clientId ? { ...o, error: err.message } : o))),
  });
  return {
    send: (text: string) => mutate({ text, clientId: crypto.randomUUID() }),
    retry: (o: Outgoing) => mutate({ text: o.text, clientId: o.clientId }),
    discard: (o: Outgoing) => setOutbox((old) => old.filter((x) => x.clientId !== o.clientId)),
  };
}

/** Marks a channel read up to a message; updates the counts at once. */
export function useMarkRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ channelId, lastId }: { channelId: string; lastId: string }) =>
      api(`/chat/${channelId}/read`, { method: 'POST', body: { lastId } }),
    onMutate: async ({ channelId }) => {
      await qc.cancelQueries({ queryKey: channelsKey }); // an older answer must not put the count back
      qc.setQueryData<{ channels: ChannelSummary[] }>(channelsKey, (old) =>
        old ? { channels: old.channels.map((c) => (c.id === channelId ? { ...c, unread: 0 } : c)) } : old,
      );
    },
    onError: () => void qc.invalidateQueries({ queryKey: channelsKey }), // bring the real count back
  });
}

export function useChatPeople(enabled: boolean) {
  return useQuery({
    queryKey: [...chatKey, 'people'],
    queryFn: () => api<{ people: ChatPerson[] }>('/chat/people'),
    enabled,
    staleTime: 30_000,
  });
}

export function useStartDm() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) =>
      api<{ channel: ChannelSummary }>('/chat/dm', { method: 'POST', body: { userId } }),
    // Add it to the list at once, so opening it never shows "not available" while the list refetches.
    onSuccess: ({ channel }) => {
      qc.setQueryData<{ channels: ChannelSummary[] }>(channelsKey, (old) =>
        old && !old.channels.some((c) => c.id === channel.id)
          ? { channels: [...old.channels, channel] }
          : old,
      );
      void qc.invalidateQueries({ queryKey: channelsKey });
    },
  });
}
