import { DEFAULT_ROLE_PERMISSIONS } from '@ariforce/contracts';
import type { LucideIcon } from 'lucide-react';
import {
  CheckCheck,
  LockKeyhole,
  ScrollText,
  UserCog,
  UserPlus,
  CalendarRange,
  Pill,
  Package,
  Network,
  FileSpreadsheet,
  Stethoscope,
  IndianRupee,
  Target,
  ChartNoAxesColumn,
  CircleAlert,
  ClipboardList,
  LayoutDashboard,
  ReceiptText,
  CalendarOff,
  CalendarDays,
  Tags,
  Layers,
  Route,
  Megaphone,
  Map,
  ShoppingCart,
} from 'lucide-react';

import { seesExpenses } from './expenses/model';
import { seesLeave } from './leave/model';

import { WRITE_ROUTES, canReviewSignups } from './permissions';
import { ROLES, isApprover, isSystemAdmin, roleLevel, type Role } from './roles';

export { ROLE_LABEL, type Role } from './roles';

export const SALES = ROLES.filter(
  (r) => !isSystemAdmin(r) && r !== 'hr' && r !== 'distribution_head',
);
export const APPROVERS = ROLES.filter(isApprover);

export type NavSectionId =
  'workspace' | 'field' | 'business' | 'performance' | 'intelligence' | 'admin';

/** Sidebar sections, in order. A section with no item visible to the role is not rendered. */
export const NAV_SECTIONS: { id: NavSectionId; title: string }[] = [
  { id: 'workspace', title: 'Workspace' },
  { id: 'field', title: 'Field Force' },
  { id: 'business', title: 'Business' },
  { id: 'performance', title: 'Performance' },
  { id: 'intelligence', title: 'Intelligence' },
  { id: 'admin', title: 'Administration' },
];

export type NavItem = {
  slug: string;
  title: string;
  href: string;
  icon: LucideIcon;
  roles: Role[];
  section: NavSectionId;
};

/**
 * Only pages that exist are listed; each new page adds itself here when it ships.
 * Managers' pages show their team; a Business Manager sees their own numbers on the same page.
 */
export const NAV: NavItem[] = [
  {
    slug: '',
    title: 'Dashboard',
    href: '/',
    icon: LayoutDashboard,
    roles: [...SALES, 'distribution_head'],
    section: 'workspace',
  },
  { slug: 'dcr', title: 'DCR', href: '/dcr', icon: ClipboardList, roles: SALES, section: 'field' },
  {
    slug: 'tour-plans',
    title: 'Tour Plans',
    href: '/tour-plans',
    icon: CalendarRange,
    roles: SALES,
    section: 'field',
  },
  {
    slug: 'expenses',
    title: 'Expenses',
    href: '/expenses',
    icon: ReceiptText,
    roles: ROLES.filter(seesExpenses),
    section: 'field',
  },
  {
    slug: 'sfc',
    title: 'SFC',
    href: '/sfc',
    icon: Route,
    // ABM and above, Director and System Admin (TA/DA fare chart of the team).
    roles: ROLES.filter((r) => roleLevel(r) >= 2 || isSystemAdmin(r)),
    section: 'field',
  },
  {
    slug: 'leave',
    title: 'Leave',
    href: '/leave',
    icon: CalendarOff,
    roles: ROLES.filter(seesLeave),
    section: 'field',
  },
  {
    slug: 'doctors',
    title: 'Doctors',
    href: '/doctors',
    icon: Stethoscope,
    roles: ROLES.filter((r) => r !== 'hr' && r !== 'distribution_head'),
    section: 'business',
  },
  {
    slug: 'chemists',
    title: 'Chemists',
    href: '/chemists',
    icon: Pill,
    roles: ROLES.filter((r) => r !== 'hr' && r !== 'distribution_head'),
    section: 'business',
  },
  {
    slug: 'pob',
    title: 'POB',
    href: '/pob',
    icon: ShoppingCart,
    roles: [...SALES.filter((r) => r !== 'accountant'), 'system_admin'],
    section: 'business',
  },
  {
    slug: 'stockists',
    title: 'Stockists',
    href: '/stockists',
    icon: Package,
    roles: ROLES.filter((r) => r !== 'hr'),
    section: 'business',
  },
  {
    slug: 'aws-ss',
    title: 'AWS & SS',
    href: '/aws-ss',
    icon: ScrollText,
    roles: [...SALES, 'distribution_head'],
    section: 'business',
  },
  {
    slug: 'sales',
    title: 'Sales',
    href: '/sales',
    icon: IndianRupee,
    roles: [...SALES, 'distribution_head'],
    section: 'performance',
  },
  {
    slug: 'coverage',
    title: 'Coverage',
    href: '/coverage',
    icon: Target,
    roles: SALES,
    section: 'performance',
  },
  {
    slug: 'team',
    title: 'Team Performance',
    href: '/team',
    icon: ChartNoAxesColumn,
    roles: APPROVERS,
    section: 'performance',
  },
  {
    slug: 'reports',
    title: 'Reports',
    href: '/reports',
    icon: FileSpreadsheet,
    roles: SALES,
    section: 'performance',
  },
  {
    slug: 'exceptions',
    title: 'Exceptions',
    href: '/exceptions',
    icon: CircleAlert,
    roles: ROLES.filter((r) => (DEFAULT_ROLE_PERMISSIONS[r] ?? []).includes('field:read')),
    section: 'intelligence',
  },
  {
    slug: 'my-team',
    title: 'My Team',
    href: '/my-team',
    icon: Network,
    roles: APPROVERS,
    section: 'admin',
  },
  {
    slug: 'approvals',
    title: 'Approvals',
    href: '/approvals',
    icon: CheckCheck,
    roles: ROLES.filter((r) => (DEFAULT_ROLE_PERMISSIONS[r] ?? []).includes('approvals:decide')),
    section: 'admin',
  },
  {
    slug: 'unlocks',
    title: 'Unlocks',
    href: '/unlocks',
    icon: LockKeyhole,
    roles: ROLES.filter((r) => (DEFAULT_ROLE_PERMISSIONS[r] ?? []).includes('dcr_unlock:decide')),
    section: 'admin',
  },
  {
    slug: 'audit',
    title: 'Audit log',
    href: '/audit',
    icon: ScrollText,
    roles: ROLES.filter((r) => (DEFAULT_ROLE_PERMISSIONS[r] ?? []).includes('audit:read')),
    section: 'admin',
  },
  {
    slug: 'sign-up-requests',
    title: 'Sign-up requests',
    href: '/sign-up-requests',
    icon: UserPlus,
    roles: ROLES.filter(canReviewSignups),
    section: 'admin',
  },
  {
    slug: 'invites',
    title: 'Invite people',
    href: '/admin/invites',
    icon: UserPlus,
    // System admin or director with users:write (the API's isAdmin): any hierarchy role, any HQ, company-wide.
    roles: ROLES.filter(
      (r) =>
        (isSystemAdmin(r) || r === 'director') &&
        (DEFAULT_ROLE_PERMISSIONS[r] ?? []).includes('users:write' as never),
    ),
    section: 'admin',
  },
  {
    slug: 'people',
    title: 'People',
    href: '/admin/people',
    icon: UserCog,
    // Same gate as Invite people: system admin or director with users:write.
    roles: ROLES.filter(
      (r) =>
        (isSystemAdmin(r) || r === 'director') &&
        (DEFAULT_ROLE_PERMISSIONS[r] ?? []).includes('users:write' as never),
    ),
    section: 'admin',
  },
  {
    slug: 'org-chart',
    title: 'Organizational chart',
    href: '/admin/org-chart',
    icon: Network,
    roles: ['director', 'system_admin'],
    section: 'admin',
  },
  {
    slug: 'organization',
    title: 'Organization',
    href: '/admin/organization',
    icon: Map,
    roles: ROLES.filter(
      (r) =>
        (isSystemAdmin(r) || r === 'director' || r === 'hr') &&
        (DEFAULT_ROLE_PERMISSIONS[r] ?? []).includes('users:write' as never),
    ),
    section: 'admin',
  },
  {
    slug: 'leave-setup',
    title: 'Leave setup',
    href: '/admin/leave',
    icon: CalendarDays,
    roles: ROLES.filter(
      (r) =>
        (isSystemAdmin(r) || r === 'director') &&
        (DEFAULT_ROLE_PERMISSIONS[r] ?? []).includes('users:write' as never),
    ),
    section: 'admin',
  },
  {
    slug: 'company-message',
    title: 'Company message',
    href: '/admin/message',
    icon: Megaphone,
    roles: ['director', 'system_admin'],
    section: 'admin',
  },
  {
    slug: 'product-prices',
    title: 'Product prices',
    href: '/admin/product-prices',
    icon: Tags,
    roles: ['system_admin'],
    section: 'admin',
  },
  {
    slug: 'divisions',
    title: 'Divisions',
    href: '/admin/divisions',
    icon: Layers,
    roles: ['system_admin'],
    section: 'admin',
  },
  {
    slug: 'exception-rules',
    title: 'Exception rules',
    href: '/settings/exception-rules',
    icon: CircleAlert,
    // The rules API needs field:read too (sysadmin gets 403), so hide it from roles without it.
    roles: ROLES.filter((r) =>
      ['settings:write', 'field:read'].every((p) =>
        (DEFAULT_ROLE_PERMISSIONS[r] ?? []).includes(p as never),
      ),
    ),
    section: 'admin',
  },
];

/** Where a role lands after sign-in: the first nav item it can see (SFC is a tool, never a landing page). */
export function homeFor(role: Role): string {
  if (role === 'hr') return '/hr';
  // SFC is never a landing page; System Admin pays claims but lands on the masters, not Expenses.
  const skip = (slug: string) => slug === 'sfc' || (slug === 'expenses' && isSystemAdmin(role));
  return NAV.find((n) => !skip(n.slug) && n.roles.includes(role))?.href ?? '/';
}

/**
 * Route guard table: the sidebar items, the masters lists (readable by every sales role; the sidebar
 * shows Doctors at /doctors, Chemists and Stockists here) and the write-only routes from lib/permissions.
 * Longest prefix wins.
 */
export const GUARDS: { href: string; roles: readonly Role[] }[] = [
  // Doctors, Chemists and Stockists are readable by every role; their /{kind}/import needs a writer.
  ...NAV,
  ...WRITE_ROUTES,
];

export function canSee(role: Role, pathname: string): boolean {
  const item = [...GUARDS]
    .sort((a, b) => b.href.length - a.href.length)
    .find((n) => (n.href === '/' ? pathname === '/' : pathname.startsWith(n.href)));
  return !item || item.roles.includes(role);
}
