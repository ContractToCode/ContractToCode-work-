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
