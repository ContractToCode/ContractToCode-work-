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
  },
  cofounder: {
    id: 'cofounder',
    label: 'Co-founder',
    section: 'founders',
    seesAllSections: true,
    managesPeople: true,
    managesFounders: false,
    updateForm: 'founder',
  },
  bde: {
    id: 'bde',
    label: 'BDE',
    section: 'bde',
    seesAllSections: false,
    managesPeople: false,
    managesFounders: false,
    updateForm: 'bde',
  },
  developer: {
    id: 'developer',
    label: 'Developer',
    section: 'developers',
    seesAllSections: false,
    managesPeople: false,
    managesFounders: false,
    updateForm: 'developer',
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
