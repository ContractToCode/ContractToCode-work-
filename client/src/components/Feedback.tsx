import type { ReactNode } from 'react';
import { AnimatePresence, m } from 'motion/react';
import type { IconName } from '../design/icons.ts';
import { Icon } from './Icon.tsx';
import { Button } from './Button.tsx';
import { useOnline } from '../lib/hooks.ts';

type Tone = 'success' | 'error' | 'info';
const tones: Record<Tone, { box: string; icon: IconName }> = {
  success: { box: 'bg-online-tint text-on-online-tint', icon: 'check_circle' },
  error: { box: 'bg-blocker-tint text-on-blocker-tint', icon: 'error' },
  info: { box: 'bg-surface-low text-on-surface', icon: 'info' },
};

/** Inline banner from the screens (e.g. "Prepared CSV summary…"). */
export function Banner({
  tone,
  children,
  onDismiss,
}: {
  tone: Tone;
  children: ReactNode;
  onDismiss?: () => void;
}) {
  const t = tones[tone];
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={[
        'flex items-start justify-between gap-gutter-md rounded-base border border-outline-variant p-gutter-md',
        t.box,
      ].join(' ')}
    >
      <div className="flex items-start gap-2 text-label-lg">
        <Icon name={t.icon} size={20} className="mt-px" />
        <div>{children}</div>
      </div>
      {onDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss"
          className="-m-1 rounded-sm p-1 hover:bg-black/5"
        >
          <Icon name="close" size={18} />
        </button>
      ) : null}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  children,
  action,
}: {
  icon: IconName;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-start gap-3 border-y border-outline-variant py-section">
      <Icon name={icon} size={28} className="text-on-surface-variant" />
      <h2 className="text-title-md text-on-surface">{title}</h2>
      {children ? <p className="max-w-prose text-body-md text-on-surface-variant">{children}</p> : null}
      {action}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-3 border-y border-outline-variant py-section">
      <Icon name="error" size={28} className="text-blocker" />
      <h2 className="text-title-md text-on-surface">This didn’t load</h2>
      <p className="max-w-prose text-body-md text-on-surface-variant">{message}</p>
      {onRetry ? (
        <Button variant="secondary" size="sm" icon="restart_alt" onClick={onRetry}>
          Try again
        </Button>
      ) : null}
    </div>
  );
}

/** Grey placeholder rows shaped like the real list rows. */
export function RowSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div
      aria-busy="true"
      aria-label="Loading"
      className="divide-y divide-outline-variant border-b border-outline-variant"
    >
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 py-gutter-md">
          <span className="size-9 animate-pulse rounded-full bg-surface-high" />
          <span className="h-4 w-40 animate-pulse rounded-sm bg-surface-high" />
          <span className="ml-auto hidden h-4 w-48 animate-pulse rounded-sm bg-surface-mid md:block" />
        </div>
      ))}
    </div>
  );
}

export function OfflineBar() {
  const online = useOnline();
  return (
    <AnimatePresence>
      {online ? null : (
        <m.div
          role="status"
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0, transition: { duration: 0.2 } }}
          exit={{ opacity: 0, transition: { duration: 0.15 } }}
          className="fixed inset-x-0 top-0 z-50 flex items-center justify-center gap-2 bg-primary px-gutter-md py-2 text-label-lg text-on-primary"
        >
          <Icon name="wifi_off" size={18} />
          You’re offline. Changes will fail until you’re back online.
        </m.div>
      )}
    </AnimatePresence>
  );
}
