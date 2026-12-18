import { addDays, daysBetween } from '@hub/shared/updates.ts';
import { formatDay } from '../../lib/format.ts';

export type FollowTone = 'overdue' | 'today' | 'later' | 'none';

/** "Today", "Tomorrow", "Overdue · 12 Dec", "Fri, 20 Dec", "Not set". */
export function followUp(date: string | null, today: string): { label: string; tone: FollowTone } {
  if (!date) return { label: 'Not set', tone: 'none' };
  const d = daysBetween(today, date);
  if (d < 0) return { label: `Overdue · ${formatDay(date, 'dayMonth')}`, tone: 'overdue' };
  if (d === 0) return { label: 'Today', tone: 'today' };
  if (d === 1) return { label: 'Tomorrow', tone: 'later' };
  return { label: formatDay(date, 'short').replace(/ \d{4}$/, ''), tone: 'later' };
}

export const followTone: Record<FollowTone, string> = {
  overdue: 'text-on-blocker-tint',
  today: 'text-on-surface font-semibold',
  later: 'text-on-surface-variant',
  none: 'text-on-surface-variant',
};

export const quickDates = (today: string) => ({ today, tomorrow: addDays(today, 1), '2d': addDays(today, 2) });
