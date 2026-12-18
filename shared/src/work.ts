/** Leads & clients, tasks and calendar: statuses and labels shared by the server and the client. No Zod here. */

export const LEAD_STATUSES = ['talking', 'closed', 'building', 'review', 'delivered', 'lost'] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];
export const LEAD_STATUS_LABEL: Record<LeadStatus, string> = {
  talking: 'Talking',
  closed: 'Closed',
  building: 'Building',
  review: 'Client review',
  delivered: 'Delivered',
  lost: 'Lost',
};
/** The client path after a deal is closed (shown as the status list on the client page). */
export const CLIENT_PATH: LeadStatus[] = ['talking', 'closed', 'building', 'review', 'delivered'];
/** Open leads older than this are flagged ("Open 3 days"). */
export const LEAD_STALE_DAYS = 3;
export const LEAD_VIEWS = ['open', 'followup', 'clients', 'lost'] as const;
export type LeadView = (typeof LEAD_VIEWS)[number];
export const isClientStatus = (s: LeadStatus) => s !== 'talking' && s !== 'lost';

export const TASK_STATUSES = ['todo', 'doing', 'review', 'done'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
export const TASK_STATUS_LABEL: Record<TaskStatus, string> = { todo: 'To do', doing: 'Doing', review: 'Review', done: 'Done' };
export const TASK_PRIORITIES = ['low', 'normal', 'high'] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];
export const TASK_PRIORITY_LABEL: Record<TaskPriority, string> = { low: 'Low', normal: 'Normal', high: 'High' };

export const CALENDAR_LABEL: Record<string, string> = {
  company: 'Company',
  holiday: 'India holidays',
  founders: 'Founders',
  bde: 'BDE',
  developers: 'Developers',
};

/** Formats rupees the Indian way: 1200000 → "₹12,00,000". */
export function rupees(n: number): string {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n);
}
