/**
 * The one place that defines sections and roles.
 * To add a role or section: add it here. The server policy, the UI and the tests all read from this file.
 */

export const SECTIONS = {
  founders: { id: 'founders', label: 'Founders', short: 'Founders', color: 'founders' },
  bde: { id: 'bde', label: 'Business Development', short: 'BDE', color: 'bde' },
  developers: { id: 'developers', label: 'Developers', short: 'Developers', color: 'developers' },
} as const;

export type SectionId = keyof typeof SECTIONS;
export const SECTION_IDS = Object.keys(SECTIONS) as SectionId[];

export const ROLES = {
  founder: {
    id: 'founder',
    label: 'Founder',
    section: 'founders',
    /** Sees and manages everything. */
    seesAllSections: true,
    managesPeople: true,
    /** Only roles with this flag may create, change, reset or remove a Founder. */
    managesFounders: true,
    /** Which daily-update form this role fills in (see METRICS in updates.ts). */
    updateForm: 'founder',
    /** Leads & clients: 'manage' = all leads, amounts, edit; 'assigned' = only clients they build, no amounts, read-only. */
    leads: 'manage',
  },
  cofounder: {
    id: 'cofounder',
    label: 'Co-founder',
    section: 'founders',
    seesAllSections: true,
    managesPeople: true,
    managesFounders: false,
    updateForm: 'founder',
    leads: 'manage',
  },
  bde: {
    id: 'bde',
    label: 'BDE',
    section: 'bde',
    seesAllSections: false,
    managesPeople: false,
    managesFounders: false,
    updateForm: 'bde',
    leads: 'manage',
  },
  developer: {
    id: 'developer',
    label: 'Developer',
    section: 'developers',
    seesAllSections: false,
    managesPeople: false,
    managesFounders: false,
    updateForm: 'developer',
    leads: 'assigned',
  },
} as const satisfies Record<
  string,
  {
    id: string;
    label: string;
    section: SectionId;
    seesAllSections: boolean;
    managesPeople: boolean;
    managesFounders: boolean;
    updateForm: 'founder' | 'bde' | 'developer';
    leads: 'manage' | 'assigned';
  }
>;

export type RoleId = keyof typeof ROLES;
export const ROLE_IDS = Object.keys(ROLES) as RoleId[];

export function isRoleId(value: unknown): value is RoleId {
  return typeof value === 'string' && Object.hasOwn(ROLES, value);
}

export function sectionOf(role: RoleId): SectionId {
  return ROLES[role].section;
}

export function isFounderLevel(role: RoleId): boolean {
  return ROLES[role].seesAllSections;
}

/** Sections that currently have a role mapped to them (only these are shown in the UI). */
export const ACTIVE_SECTION_IDS: SectionId[] = SECTION_IDS.filter((s) =>
  ROLE_IDS.some((r) => ROLES[r].section === s),
);

export interface Actor {
  id: string;
  role: RoleId;
}

/** May the actor open the People screen and manage accounts at all? */
export function canManagePeople(actor: Actor): boolean {
  return ROLES[actor.role].managesPeople;
}

/**
 * May the actor change/reset/deactivate an account that currently has `targetRole`,
 * optionally giving it `newRole`? Creation is the same check with targetRole = newRole.
 */
export function canManageAccount(actor: Actor, targetRole: RoleId, newRole?: RoleId): boolean {
  if (!canManagePeople(actor)) return false;
  if (ROLES[actor.role].managesFounders) return true;
  if (targetRole === 'founder') return false;
  if (newRole === 'founder') return false;
  return true;
}

/** Roles the actor may assign when adding or editing a person. */
export function assignableRoles(actor: Actor): RoleId[] {
  return ROLE_IDS.filter((r) => canManageAccount(actor, r, r));
}

/** May the actor see data that belongs to `section`? */
export function canSeeSection(actor: Actor, section: SectionId): boolean {
  return isFounderLevel(actor.role) || sectionOf(actor.role) === section;
}

/** Replies and the full update (blocker text, numbers): only the update's owner and founders. */
export function canSeeUpdateThread(actor: Actor, ownerId: string): boolean {
  return isFounderLevel(actor.role) || actor.id === ownerId;
}

/** Founders see the dashboard (every section, every person). */
export function canSeeDashboard(actor: Actor): boolean {
  return isFounderLevel(actor.role);
}

/* ---------- Leads & clients ---------- */

/** Founders and BDEs work the (shared) lead list; developers only see clients they build. */
export function canManageLeads(actor: Actor): boolean {
  return ROLES[actor.role].leads === 'manage';
}

/** A lead is visible to lead managers, and to the developer assigned to build it. */
export function canSeeLead(actor: Actor, lead: { developerId: string | null }): boolean {
  return canManageLeads(actor) || (lead.developerId !== null && lead.developerId === actor.id);
}

/** Deal amounts (amount, advance, balance) are for founders and BDEs only. */
export function canSeeDealAmounts(actor: Actor): boolean {
  return canManageLeads(actor);
}

/* ---------- Tasks ---------- */

/** Your own section's tasks, anything assigned to you; founders see all. */
export function canSeeTask(actor: Actor, task: { section: SectionId; assigneeId: string }): boolean {
  return canSeeSection(actor, task.section) || task.assigneeId === actor.id;
}

/** Founders assign to anyone; others only to people in their own section (including themselves). */
export function canAssignTaskTo(actor: Actor, assigneeRole: RoleId): boolean {
  return isFounderLevel(actor.role) || sectionOf(assigneeRole) === sectionOf(actor.role);
}

/** Deleting a task: founders, or whoever created it. */
export function canDeleteTask(actor: Actor, task: { createdBy: string }): boolean {
  return isFounderLevel(actor.role) || task.createdBy === actor.id;
}

/* ---------- Calendar ---------- */

export const CALENDAR_IDS = ['company', 'holiday', ...ACTIVE_SECTION_IDS] as const;
export type CalendarId = 'company' | 'holiday' | SectionId;

export function isCalendarId(v: unknown): v is CalendarId {
  return typeof v === 'string' && (CALENDAR_IDS as readonly string[]).includes(v);
}

/** Company calendar and holidays are for everyone; section calendars follow section visibility. */
export function canSeeCalendar(actor: Actor, calendar: CalendarId): boolean {
  return calendar === 'company' || calendar === 'holiday' || canSeeSection(actor, calendar);
}

/** An event is visible through its calendar, or because you were invited. */
export function canSeeEvent(actor: Actor, ev: { calendar: CalendarId; attendeeIds: string[] }): boolean {
  return canSeeCalendar(actor, ev.calendar) || ev.attendeeIds.includes(actor.id);
}

/** Founders write to any calendar (holidays, company); others only to their own section's calendar. */
export function canWriteCalendar(actor: Actor, calendar: CalendarId): boolean {
  return isFounderLevel(actor.role) || calendar === sectionOf(actor.role);
}

/** Change or delete an event: founders, or its creator while they may still write to that calendar. */
export function canEditEvent(actor: Actor, ev: { calendar: CalendarId; createdBy: string }): boolean {
  return isFounderLevel(actor.role) || (ev.createdBy === actor.id && canWriteCalendar(actor, ev.calendar));
}

// ---- Chat (Stage E) ----

/** Company chat: everyone. Section channels: that section + founders. DMs: only the two people in them (not founders). */
export function canSeeChannel(
  actor: Actor,
  c: { kind: 'company' | 'section' | 'dm'; section: SectionId | null; memberIds: string[] },
): boolean {
  if (c.kind === 'company') return true;
  if (c.kind === 'section') return c.section !== null && canSeeSection(actor, c.section);
  return c.memberIds.includes(actor.id);
}

// ---- Calls (Stage F) ----

/** A channel's call is for exactly the people who can read the channel (a DM call: only its two people). */
export const canJoinCall = canSeeChannel;
