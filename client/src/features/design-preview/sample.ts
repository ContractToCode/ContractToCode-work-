// Sample content for the design preview only. Not used by real screens.
import type { Me } from '@hub/shared/types.ts';
import type { SectionId } from '@hub/shared/roles.ts';

export const founder: Me = {
  id: 'f1',
  name: 'Aarav Mehta',
  email: 'aarav@contracttocode.in',
  role: 'founder',
  section: 'founders',
  mustChangePassword: false,
  csrfToken: '',
};
export const bdeMe: Me = {
  id: 'b1',
  name: 'Priya Nair',
  email: 'priya@contracttocode.in',
  role: 'bde',
  section: 'bde',
  mustChangePassword: false,
  csrfToken: '',
};
export const devMe: Me = {
  id: 'd1',
  name: 'Rohan Kulkarni',
  email: 'rohan@contracttocode.in',
  role: 'developer',
  section: 'developers',
  mustChangePassword: false,
  csrfToken: '',
};

export type LeadStatus = 'Talking' | 'Closed' | 'Building' | 'Client review' | 'Delivered' | 'Lost';
export const LEAD_STATUSES: LeadStatus[] = ['Talking', 'Closed', 'Building', 'Client review', 'Delivered'];

export interface Lead {
  id: string;
  company: string;
  contact: string;
  phone: string;
  status: LeadStatus;
  owner: string;
  openDays: number;
  followUp: { label: string; tone: 'overdue' | 'today' | 'later' | 'none' };
  note?: string;
}

export const LEADS: Lead[] = [
  {
    id: 'l1',
    company: 'Kaveri Logistics',
    contact: 'Ramesh Iyengar',
    phone: '+91 98450 12873',
    status: 'Talking',
    owner: 'Sneha Reddy',
    openDays: 4,
    followUp: { label: 'Overdue · yesterday', tone: 'overdue' },
    note: 'Wants 15% off the annual retainer',
  },
  {
    id: 'l2',
    company: 'BlueDart vendor team',
    contact: 'Anil Kapoor',
    phone: '+91 99001 44120',
    status: 'Talking',
    owner: 'Vikram Joshi',
    openDays: 2,
    followUp: { label: 'Today, 11:00', tone: 'today' },
  },
  {
    id: 'l3',
    company: 'Zephyr Foods',
    contact: 'Meghna Rao',
    phone: '+91 90080 33215',
    status: 'Talking',
    owner: 'Priya Nair',
    openDays: 1,
    followUp: { label: 'Tomorrow', tone: 'later' },
  },
  {
    id: 'l4',
    company: 'Pune Freight Co.',
    contact: 'Sanjay Kulkarni',
    phone: '+91 98220 71904',
    status: 'Talking',
    owner: 'Vikram Joshi',
    openDays: 3,
    followUp: { label: 'Fri, 19 Dec', tone: 'later' },
  },
  {
    id: 'l5',
    company: 'Sri Lakshmi Textiles International Exports Pvt. Ltd.',
    contact: 'Venkatesh Subramanian',
    phone: '+91 94430 55678',
    status: 'Talking',
    owner: 'Priya Nair',
    openDays: 0,
    followUp: { label: 'Mon, 22 Dec', tone: 'later' },
  },
  {
    id: 'l6',
    company: 'NammaHealth',
    contact: 'Dr. Kiran Shetty',
    phone: '+91 98860 20417',
    status: 'Building',
    owner: 'Priya Nair',
    openDays: 0,
    followUp: { label: 'No follow-up', tone: 'none' },
  },
  {
    id: 'l7',
    company: 'FinServe',
    contact: 'Arjun Malhotra',
    phone: '+91 98111 90032',
    status: 'Client review',
    owner: 'Sneha Reddy',
    openDays: 0,
    followUp: { label: 'No follow-up', tone: 'none' },
  },
  {
    id: 'l8',
    company: 'Medisync Clinics',
    contact: 'Fatima Sheikh',
    phone: '+91 97400 61120',
    status: 'Lost',
    owner: 'Vikram Joshi',
    openDays: 0,
    followUp: { label: 'No follow-up', tone: 'none' },
  },
];

export interface Task {
  id: string;
  title: string;
  client: string;
  section: SectionId;
  assignee: string;
  priority: 'High' | 'Normal' | 'Low';
  due: { label: string; overdue?: boolean };
  status: 'To do' | 'Doing' | 'Review' | 'Done';
  blocker?: boolean;
}

export const TASKS: Task[] = [
  {
    id: 't1',
    title: 'Schedule NammaHealth CTO workshop',
    client: 'NammaHealth',
    section: 'bde',
    assignee: 'Priya Nair',
    priority: 'Normal',
    due: { label: 'Mon, 22 Dec' },
    status: 'To do',
  },
  {
    id: 't2',
    title: 'Playwright smoke tests for CSV export',
    client: 'FinServe',
    section: 'developers',
    assignee: 'Siddharth Rao',
    priority: 'Normal',
    due: { label: 'Fri, 19 Dec' },
    status: 'To do',
  },
  {
    id: 't3',
    title: 'FinServe Razorpay webhook secret',
    client: 'FinServe',
    section: 'developers',
    assignee: 'Ananya Iyer',
    priority: 'High',
    due: { label: 'Yesterday', overdue: true },
    status: 'Doing',
    blocker: true,
  },
  {
    id: 't4',
    title: 'Load test tenant isolation queries',
    client: 'FinServe',
    section: 'developers',
    assignee: 'Rohan Kulkarni',
    priority: 'High',
    due: { label: 'Today' },
    status: 'Doing',
  },
  {
    id: 't5',
    title: 'Kaveri Logistics 15% retainer discount',
    client: 'Kaveri Logistics',
    section: 'bde',
    assignee: 'Sneha Reddy',
    priority: 'High',
    due: { label: 'Today' },
    status: 'Review',
    blocker: true,
  },
  {
    id: 't6',
    title: 'Multi-tenant RBAC staging migration',
    client: 'FinServe',
    section: 'developers',
    assignee: 'Rohan Kulkarni',
    priority: 'Normal',
    due: { label: '16 Dec' },
    status: 'Done',
  },
];

export const DEVELOPERS = [
  'Rohan Kulkarni',
  'Ananya Iyer',
  'Siddharth Rao',
  'Meera Krishnan',
  'Karthik Nair',
];

export const CHANNELS: {
  name: string;
  section: SectionId | 'company';
  unread: number;
  last: string;
  live?: boolean;
}[] = [
  { name: 'all-hands', section: 'company', unread: 0, last: 'Aarav: Friday ship is on for 17:00.' },
  { name: 'bde', section: 'bde', unread: 2, last: 'Sneha: Kaveri want an answer by Friday.' },
  {
    name: 'developers',
    section: 'developers',
    unread: 3,
    last: 'Rohan: RBAC migration is live on staging.',
    live: true,
  },
  { name: 'founders', section: 'founders', unread: 0, last: 'Kavita: Let’s review pricing on Monday.' },
];

export const DMS: { name: string; section: SectionId; unread: number; last: string; online: boolean }[] = [
  {
    name: 'Kavita Deshmukh',
    section: 'founders',
    unread: 1,
    last: 'Can you check the FinServe invoice?',
    online: true,
  },
  { name: 'Priya Nair', section: 'bde', unread: 0, last: 'Sent the SOW, thanks!', online: true },
  {
    name: 'Ananya Iyer',
    section: 'developers',
    unread: 0,
    last: 'Still waiting on their IT team.',
    online: false,
  },
];
