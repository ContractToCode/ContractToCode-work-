import type { RoleId, SectionId } from './roles.ts';

export type AccountStatus = 'active' | 'invited' | 'deactivated';

/** The signed-in user, as returned by GET /api/auth/me. */
export interface Me {
  id: string;
  name: string;
  email: string;
  role: RoleId;
  section: SectionId;
  mustChangePassword: boolean;
  csrfToken: string;
}

/** A row on the People screen. */
export interface Person {
  id: string;
  name: string;
  email: string;
  role: RoleId;
  section: SectionId;
  status: AccountStatus;
  /** True while the person still has to replace a temporary password. */
  pendingFirstLogin: boolean;
  /** ISO time the temporary password stops working (only while pendingFirstLogin). */
  tempPasswordExpiresAt: string | null;
  lastSeenAt: string | null;
  createdAt: string;
  /** Whether the signed-in user may change this account (server-computed). */
  canManage: boolean;
}

export interface TempPasswordResult {
  person: Person;
  /** Shown once. Never stored in plain text on the server. */
  tempPassword: string;
  expiresAt: string;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    fields?: Record<string, string>;
  };
}

// ---------- Daily updates (Stage B) ----------

/** Who someone is, as shown next to an update or reply. */
export interface PersonRef {
  id: string;
  name: string;
  role: RoleId;
  section: SectionId;
}

export interface Reply {
  id: string;
  author: PersonRef;
  text: string;
  createdAt: string;
}

/** The signed-in person's own update for one IST day (My day). */
export interface MyUpdate {
  id: string | null;
  date: string;
  status: 'none' | 'draft' | 'posted';
  done: string;
  next: string;
  blockers: string;
  metrics: Record<string, number>;
  savedAt: string | null;
  postedAt: string | null;
  /** Replies from founders (and the person's own answers). Only the owner and founders ever receive these. */
  replies: Reply[];
}

/** A posted update as founders see it on the dashboard. */
export interface UpdateEntry {
  id: string;
  person: PersonRef;
  postedAt: string;
  done: string;
  next: string;
  blockers: string;
  metrics: Record<string, number>;
  replies: Reply[];
}

export interface DashboardGroup {
  section: SectionId;
  members: number;
  posted: number;
  totals: Record<string, number>;
  updates: UpdateEntry[];
}

export interface NotPosted {
  person: PersonRef;
  online: boolean;
  lastSeenAt: string | null;
  pendingFirstLogin: boolean;
}

export interface Dashboard {
  date: string;
  today: string;
  total: number;
  posted: number;
  /** Per person, in order, for the mobile progress bar. */
  progress: { person: PersonRef; state: 'posted' | 'blocker' | 'none' }[];
  blockers: UpdateEntry[];
  groups: DashboardGroup[];
  notPosted: NotPosted[];
}

export type GridCell = 'posted' | 'blocker' | 'none' | 'before';

export interface PostingGrid {
  from: string;
  to: string;
  dates: string[];
  rows: { person: PersonRef; cells: GridCell[] }[];
}

export interface SectionView {
  section: SectionId;
  date: string;
  updates: { id: string; person: PersonRef; postedAt: string; done: string; hasBlocker: boolean }[];
  members: { person: PersonRef; state: 'posted' | 'blocker' | 'none'; online: boolean }[];
}

export interface NotificationItem {
  id: string;
  kind: 'reply' | 'task' | 'client';
  text: string;
  /** Where to go: the update's date (My day) or dashboard. */
  link: string;
  createdAt: string;
  read: boolean;
}

/* ---------- Stage D ---------- */

export interface LeadHistoryItem {
  at: string;
  by: string; // name
  text: string; // "moved it to Building"
}

export interface Deal {
  /** null when the viewer may not see amounts (developers). */
  amount: number | null;
  advancePaid: number | null;
  deliveryDate: string;
  developer: PersonRef | null;
}

export interface LeadSummary {
  id: string;
  company: string;
  contact: string;
  phone: string;
  status: import('./work.ts').LeadStatus;
  nextFollowUp: string | null;
  /** Whole days the lead has been open (Talking); null once closed or lost. */
  openDays: number | null;
  owner: PersonRef | null;
  deal: Deal | null;
}

export interface LeadDetail extends LeadSummary {
  email: string;
  note: string;
  history: LeadHistoryItem[];
  openTasks: number;
  canEdit: boolean;
}

export interface LeadCounts {
  open: number;
  followup: number;
  clients: number;
  lost: number;
  stale: number;
}

export interface TaskItem {
  id: string;
  title: string;
  notes: string;
  section: import('./roles.ts').SectionId;
  status: import('./work.ts').TaskStatus;
  priority: import('./work.ts').TaskPriority;
  dueDate: string | null;
  blocked: boolean;
  order: number;
  assignee: PersonRef;
  /** null if there's no client, or the viewer can't see that client. */
  client: { id: string; company: string } | null;
  createdBy: string;
  canDelete: boolean;
}

export interface CalendarEvent {
  id: string;
  calendar: import('./roles.ts').CalendarId;
  title: string;
  allDay: boolean;
  start: string;
  end: string;
  note: string;
  attendees: PersonRef[];
  canEdit: boolean;
}

/** Computed, not stored: task deadlines (and, for founders, blockers) shown on the calendar. */
export interface CalendarMarker {
  kind: 'deadline' | 'blocker';
  date: string;
  title: string;
  person: PersonRef;
  link: string;
}

// ---- Chat (Stage E) ----

export interface ChatPerson extends PersonRef {
  /** Null when you may not see this person's online status (only founders and section-mates may). */
  online: boolean | null;
}

export interface ChannelSummary {
  id: string;
  kind: 'company' | 'section' | 'dm';
  section: SectionId | null;
  /** "all-hands", "bde"… or, for a DM, the other person's name. */
  name: string;
  /** The other person in a DM. */
  with: (ChatPerson & { active: boolean }) | null;
  memberCount: number;
  unread: number;
  last: { id: string; text: string; author: string; by: PersonRef | null; at: string } | null;
}

export interface ChatMessage {
  id: string;
  author: PersonRef;
  text: string;
  createdAt: string;
  /** "Discuss in chat": the update this message is about. */
  about: { label: string; link: string } | null;
}

// ---- Calls (Stage F) ----

/** A call going on now in a channel you may see. */
export interface ActiveCall {
  channelId: string;
  kind: 'company' | 'section' | 'dm';
  section: SectionId | null;
  /** "all-hands", "bde"… or, for a DM, the other person's name. */
  name: string;
  startedAt: string;
  people: PersonRef[];
  /** Just started, and you haven't joined or declined: your Hub should ring. */
  ringing: boolean;
  /** Direct calls: who pressed Decline. */
  declined: string[];
}

/** The quick "anything new?" answer for browsers without a live connection. */
export interface Pulse {
  calls: { enabled: boolean; calls: ActiveCall[] };
  /** Changes whenever a message arrives in a channel you can read, or you read one somewhere else. */
  chat: string;
  /** Changes when someone whose online status you may see comes or goes. */
  online: string;
}

export interface CallTicket {
  url: string;
  token: string;
  /** This month's free minutes are used up: explains why connecting may be refused. */
  outOfMinutes: boolean;
}

export interface CallUsage {
  minutes: number;
  limit: number;
  /** True from 80% of the limit. */
  warn: boolean;
}
