import { addDays, istDate } from '@hub/shared/updates.ts';
import type { CalendarEvent, CalendarMarker } from '@hub/shared/types.ts';

/** Everything on the calendar is shown in IST, whatever the device's time zone. */
const IST_MS = 5.5 * 3_600_000;

/** Minutes since IST midnight at which an event ends on its start day (an end at the next midnight is 24:00). */
export function endMinutes(e: { start: string; end: string }): number {
  const m = istMinutes(e.end);
  return m === 0 && Date.parse(e.end) > Date.parse(e.start) ? 1440 : m;
}

/** Minutes since IST midnight for an instant. */
export function istMinutes(iso: string): number {
  const d = new Date(Date.parse(iso) + IST_MS);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

/** "YYYY-MM-DD" + "HH:MM" (IST) → ISO with offset, for the API. */
export const istIso = (date: string, time: string) => `${date}T${time}:00+05:30`;

export const hhmm = (mins: number) =>
  `${String(Math.floor(mins / 60) % 24).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;

/** 0 = Sunday. */
export const weekday = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();
export const startOfWeek = (date: string) => addDays(date, -weekday(date));
export const startOfMonth = (date: string) => `${date.slice(0, 8)}01`;
export function addMonths(date: string, n: number): string {
  const [y, m] = date.split('-').map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 10);
}

const monthFmt = new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', month: 'long', year: 'numeric' });
export const monthTitle = (date: string) => monthFmt.format(new Date(`${date}T12:00:00Z`));
const dayHead = new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', weekday: 'short' });
export const shortWeekday = (date: string) => dayHead.format(new Date(`${date}T12:00:00Z`));

/** IST days an event covers (all-day events end at the end of their last day). */
export function eventDays(e: Pick<CalendarEvent, 'start' | 'end'>): string[] {
  const first = istDate(new Date(e.start));
  const last = istDate(new Date(Date.parse(e.end) - 1));
  const out: string[] = [];
  for (let d = first; d <= last && out.length < 40; d = addDays(d, 1)) out.push(d);
  return out;
}

/** Timed events that fit inside one IST day go in the hour grid; the rest go in the all-day row. */
export const isTimedOn = (e: CalendarEvent) => !e.allDay && eventDays(e).length === 1;

export function timeRange(e: CalendarEvent): string {
  if (e.allDay) return 'All day';
  const days = eventDays(e);
  const s = hhmm(istMinutes(e.start));
  const t = hhmm(istMinutes(e.end));
  return days.length > 1 ? `${s} – ${t} (${days.length} days)` : `${s} – ${t} IST`;
}

/** Side-by-side lanes for overlapping events in one day column. */
export function lanes<T extends { start: string; end: string }>(events: T[]): { e: T; lane: number; of: number }[] {
  const sorted = [...events].sort((a, b) => a.start.localeCompare(b.start) || b.end.localeCompare(a.end));
  const out: { e: T; lane: number; of: number }[] = [];
  let cluster: { e: T; lane: number; of: number }[] = [];
  let clusterEnd = '';
  const flush = () => {
    const n = Math.max(1, ...cluster.map((c) => c.lane + 1));
    cluster.forEach((c) => (c.of = n));
    out.push(...cluster);
    cluster = [];
  };
  for (const e of sorted) {
    if (cluster.length && e.start >= clusterEnd) flush();
    const used = new Set(cluster.filter((c) => c.e.end > e.start).map((c) => c.lane));
    let lane = 0;
    while (used.has(lane)) lane++;
    cluster.push({ e, lane, of: 1 });
    if (e.end > clusterEnd || cluster.length === 1) clusterEnd = e.end > clusterEnd ? e.end : clusterEnd;
  }
  if (cluster.length) flush();
  return out;
}

export type Layer = CalendarEvent['calendar'] | 'markers';

export const chipTone: Record<Layer, string> = {
  founders: 'bg-founders-tint text-on-founders-tint border-founders',
  company: 'bg-surface-low text-on-surface border-on-surface-variant',
  bde: 'bg-bde-tint text-on-bde-tint border-bde',
  developers: 'bg-developers-tint text-on-developers-tint border-developers',
  holiday: 'bg-online-tint text-on-online-tint border-online',
  markers: 'bg-blocker-tint text-on-blocker-tint border-blocker',
};
export const dotTone: Record<Layer, string> = {
  founders: 'bg-founders',
  company: 'bg-on-surface-variant',
  bde: 'bg-bde',
  developers: 'bg-developers',
  holiday: 'bg-online',
  markers: 'bg-blocker',
};

export const markerLabel = (m: CalendarMarker) => (m.kind === 'deadline' ? 'Deadline' : 'Blocker');
