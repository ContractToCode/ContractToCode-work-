/**
 * Daily updates: the numbers each role reports, the IST day rules, and shared limits.
 * No Zod here, so the client can import it without pulling Zod into the first-load bundle.
 */
import { ROLES, type RoleId } from './roles.ts';

export type UpdateForm = (typeof ROLES)[RoleId]['updateForm'];

export interface MetricDef {
  key: string;
  /** Label on My day ("Calls") and in totals ("42 calls"). */
  label: string;
  unit: string;
  /** Step for the − / + buttons. Hours move in halves. */
  step: number;
  max: number;
}

export const METRICS: Record<UpdateForm, MetricDef[]> = {
  founder: [],
  bde: [
    { key: 'calls', label: 'Calls', unit: 'calls', step: 1, max: 500 },
    { key: 'leads', label: 'New leads', unit: 'leads', step: 1, max: 200 },
    { key: 'meetings', label: 'Meetings', unit: 'meetings', step: 1, max: 100 },
    { key: 'proposals', label: 'Proposals', unit: 'proposals', step: 1, max: 100 },
    { key: 'closed', label: 'Deals closed', unit: 'closed', step: 1, max: 50 },
  ],
  developer: [
    { key: 'tasks', label: 'Tasks finished', unit: 'tasks', step: 1, max: 100 },
    { key: 'bugs', label: 'Bugs fixed', unit: 'bugs', step: 1, max: 200 },
    { key: 'reviews', label: 'Code reviews', unit: 'reviews', step: 1, max: 100 },
    { key: 'hours', label: 'Hours', unit: 'hrs', step: 0.5, max: 24 },
  ],
};

export const metricsFor = (role: RoleId): MetricDef[] => METRICS[ROLES[role].updateForm];

/** Updates are due by this time (IST) — shown on the dashboard. */
export const UPDATE_DUE_IST = '19:00';
/** How many days the posting grid shows. */
export const GRID_DAYS = 14;
export const UPDATE_TEXT_MAX = 4000;
export const REPLY_TEXT_MAX = 2000;

// ---------- IST day helpers (Asia/Kolkata has no daylight saving: always UTC+05:30) ----------

export const TIME_ZONE = 'Asia/Kolkata';
const IST_OFFSET_MS = 330 * 60_000;

/** "YYYY-MM-DD" for the IST calendar day containing `at`. */
export function istDate(at: Date | number = Date.now()): string {
  return new Date(new Date(at).getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

export const isIsoDate = (v: unknown): v is string =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().startsWith(v);

/** Add whole days to an IST date string. */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** The instant an IST day ends (midnight IST of the next day), as a Date. */
export function istDayEnd(date: string): Date {
  return new Date(new Date(`${addDays(date, 1)}T00:00:00Z`).getTime() - IST_OFFSET_MS);
}

/** Inclusive list of IST dates from `from` to `to`. */
export function dateRange(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

/** Start of an IST day as an instant. */
export function istDayStart(date: string): Date {
  return new Date(new Date(`${date}T00:00:00Z`).getTime() - IST_OFFSET_MS);
}

/** Whole days from `a` to `b` (both "YYYY-MM-DD"); negative if b is earlier. */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}
