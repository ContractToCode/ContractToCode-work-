import type { RoleId } from '@hub/shared/roles.ts';
import { isFounderLevel } from '@hub/shared/roles.ts';
import type { IconName } from '../design/icons.ts';

export interface NavItem {
  to: string;
  label: string;
  icon: IconName;
  /** Which roles see it. */
  roles: (role: RoleId) => boolean;
  /** Only pages that exist are shown — nothing points at an unbuilt screen. Flip when a stage ships. */
  built: boolean;
}

const founders = (r: RoleId) => isFounderLevel(r);
const everyone = () => true;
const bde = (r: RoleId) => r === 'bde';
const team = (r: RoleId) => !isFounderLevel(r);

/** Desktop top bar, in screen order. */
export const DESKTOP_NAV: NavItem[] = [
  { to: '/dashboard', label: 'Founder dashboard', icon: 'space_dashboard', roles: founders, built: false },
  { to: '/my-day', label: 'My day', icon: 'today', roles: everyone, built: false },
  { to: '/section', label: 'Sections', icon: 'group', roles: everyone, built: false },
  { to: '/leads', label: 'Leads', icon: 'contacts', roles: (r) => founders(r) || bde(r), built: false },
  { to: '/tasks', label: 'Tasks', icon: 'task_alt', roles: everyone, built: false },
  { to: '/calendar', label: 'Calendar', icon: 'event', roles: everyone, built: false },
  { to: '/chat', label: 'Chat', icon: 'chat_bubble', roles: everyone, built: false },
  { to: '/people', label: 'People', icon: 'manage_accounts', roles: founders, built: true },
];

/** Mobile bottom bar, as decided with the owner (labelled tabs, 4 max). */
export const MOBILE_TABS: NavItem[] = [
  { to: '/dashboard', label: 'Dashboard', icon: 'space_dashboard', roles: founders, built: false },
  { to: '/my-day', label: 'My day', icon: 'today', roles: team, built: false },
  { to: '/leads', label: 'Leads', icon: 'contacts', roles: bde, built: false },
  { to: '/tasks', label: 'Tasks', icon: 'task_alt', roles: (r) => r !== 'bde', built: false },
  { to: '/chat', label: 'Chat', icon: 'chat_bubble', roles: everyone, built: false },
  { to: '/people', label: 'People', icon: 'manage_accounts', roles: founders, built: true },
  { to: '/account', label: 'More', icon: 'menu', roles: team, built: true },
];

export const visible = (items: NavItem[], role: RoleId) => items.filter((i) => i.built && i.roles(role));

/** Where each role lands after signing in. */
export function homeFor(role: RoleId): string {
  return isFounderLevel(role) ? '/people' : '/account';
}
