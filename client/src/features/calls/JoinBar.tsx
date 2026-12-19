import { Link } from 'react-router';
import type { ActiveCall, Me } from '@hub/shared/types.ts';
import { Button } from '../../components/Button.tsx';
import { Icon } from '../../components/Icon.tsx';
import { useAlerts } from '../alerts/store.ts';
import { useActiveCalls } from './api.ts';
import { dismissNotice, useCall } from './store.ts';
import { callPlace, toCallChannel, useOpenCall } from './parts.tsx';

/** Which call to offer first: a direct one, then your section's, then the company's. */
const rank = (c: ActiveCall, me: Me) =>
  c.kind === 'dm' ? 0 : c.section === me.section ? 1 : c.kind === 'company' ? 2 : 3;

/** A live call you may join, if you're not already in a call. */
export function useJoinable(me: Me, enabled = true): { call: ActiveCall | null; more: number } {
  const { data } = useActiveCalls(enabled);
  const busy = useCall((s) => s.status !== 'idle');
  const ringing = useAlerts((s) => s.ringing?.channelId); // the incoming call itself is on screen
  const calls = (data?.calls ?? []).filter((c) => c.channelId !== ringing).sort((a, b) => rank(a, me) - rank(b, me));
  return busy || !calls.length ? { call: null, more: 0 } : { call: calls[0]!, more: calls.length - 1 };
}

/** Screen 11: the green bar at the top of every screen while a call you can join is live. */
export function JoinBar({ call, more, phoneOnly }: { call: ActiveCall; more: number; phoneOnly: boolean }) {
  const open = useOpenCall();
  const n = call.people.length;
  return (
    <div
      className={['sticky top-0 z-30 bg-online-tint text-on-online-tint', phoneOnly ? 'lg:hidden' : ''].join(
        ' ',
      )}
    >
      <div className="page flex h-13 items-center justify-between gap-3">
        <p role="status" className="flex min-w-0 items-center gap-2 text-label-lg">
          <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-online" />
          <span className="truncate">
            Call is live {callPlace(call)}
            {call.kind === 'dm' ? '' : ` · ${n} ${n === 1 ? 'person' : 'people'}`}
          </span>
          {more ? (
            <Link to="/chat" className="shrink-0 underline underline-offset-4">
              +{more} more
            </Link>
          ) : null}
        </p>
        <Button variant="success" size="sm" onClick={() => open(toCallChannel(call))}>
          Join<span className="sr-only"> the call {callPlace(call)}</span>
        </Button>
      </div>
    </div>
  );
}

/** Why a call ended or didn't start, on whatever page you are. */
export function CallNotice() {
  const notice = useCall((s) => (s.status === 'idle' ? s.notice : null));
  if (!notice) return null;
  return (
    <div className="border-b border-outline-variant bg-surface text-on-surface">
      <div className="page flex min-h-13 items-center justify-between gap-3 py-2">
        <p role="alert" className="flex items-center gap-2 text-label-lg">
          <Icon name="info" size={20} className="shrink-0" />
          {notice}
        </p>
        <Button variant="text" size="sm" onClick={dismissNotice}>
          Dismiss
        </Button>
      </div>
    </div>
  );
}
