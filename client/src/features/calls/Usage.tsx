import { Link } from 'react-router';
import type { CallUsage } from '@hub/shared/types.ts';
import { Banner } from '../../components/Feedback.tsx';
import { useCallUsage } from './api.ts';

const n = (x: number) => x.toLocaleString('en-IN');

const words = (u: CallUsage) =>
  u.minutes >= u.limit
    ? 'This month’s free call minutes are used up. Calls start working again on the 1st.'
    : `Calls have used about ${n(u.minutes)} of this month’s ${n(u.limit)} free minutes. At the limit they stop until the 1st.`;

/** Founder dashboard: shown only from 80% of the free minutes. */
export function CallUsageWarning() {
  const { data } = useCallUsage(true);
  if (!data?.enabled || !data.usage.warn) return null;
  return (
    <Banner tone="error">
      {words(data.usage)}{' '}
      <Link to="/account" className="underline underline-offset-4">
        See call minutes
      </Link>
    </Banner>
  );
}

/** Your account (founders): minutes used this month. */
export function CallMinutes() {
  const { data } = useCallUsage(true);
  if (!data?.enabled) return null;
  const { minutes, limit, warn } = data.usage;
  const percent = Math.min(100, Math.round((minutes / limit) * 100));
  return (
    <section aria-labelledby="minutes" className="flex flex-col gap-3 pt-gutter-md">
      <h2 id="minutes" className="border-b border-outline-variant pb-3 text-title-lg">
        Call minutes this month
      </h2>
      <p className="text-body-lg tabular">
        About {n(minutes)} of {n(limit)} free minutes ({percent}%)
      </p>
      <div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-surface-high">
        <div
          className={['h-full', warn ? 'bg-blocker' : 'bg-primary'].join(' ')}
          style={{ width: `${percent}%` }}
        />
      </div>
      <p className="text-body-md text-on-surface-variant">
        Added up over everyone: 4 people for 30 minutes is 120. You’re never billed; calls stop at the limit
        and start again on the 1st.
      </p>
    </section>
  );
}
