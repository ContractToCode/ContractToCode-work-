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
  kind: 'reply';
  text: string;
  /** Where to go: the update's date (My day) or dashboard. */
  link: string;
  createdAt: string;
  read: boolean;
}
