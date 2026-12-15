import {
  Bike,
  Building2,
  ClipboardList,
  House,
  type LucideIcon,
  Ellipsis,
  Map as MapIcon,
  User,
  Users,
} from 'lucide-react';
import { type AppArea, areaForRole } from '@/domain/auth/access';
import type { MemberRole } from '@/domain/tenancy/types';
import { AREA_HOME, ROUTES } from '@/lib/routes';
import { MORE, type WorkArea } from './nav-groups';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /**
   * Phone: other screens this destination stands for. It lights up on them too, and their
   * screens show the group as tabs on top (`sectionTabsFor`).
   */
  covers?: readonly string[];
  /**
   * Phone: a button that opens these destinations instead of going anywhere ("Más"). `to` is
   * then only a key, not a route.
   */
  more?: readonly NavItem[];
  /** A grey second line under the label where there is room for it (the panel of "Más"). */
  detail?: string;
}

/** The bottom bar of a phone or the side bar of a desktop: only the phone groups screens. */
export type NavLayout = 'phone' | 'desktop';

/**
 * The bottom bar of a phone never holds more than five destinations (ui-system §3); the side
 * bar of a desktop lists every screen.
 */
export const MAX_NAV_ITEMS = 5;

const ACCOUNT: NavItem = { to: ROUTES.account, label: 'Cuenta', icon: User };

const CUSTOMER: NavItem[] = [
  { to: ROUTES.customerHome, label: 'Inicio', icon: House },
  { to: ROUTES.customerOrders, label: 'Pedidos', icon: ClipboardList },
];

/** The staff of the distributor: only its owners manage it (PLAN 3.2). */
const STAFF: NavItem = {
  to: ROUTES.officeStaff,
  label: 'Personal',
  icon: Users,
  detail: 'Quién trabaja contigo',
};

function moreOf(area: WorkArea, layout: NavLayout): NavItem[] {
  return MORE[area].flatMap(({ label, icon, items }) => {
    const [first, ...rest] = items;
    if (layout === 'desktop' || !first || rest.length === 0) return items;
    return [{ to: first.to, label, icon, covers: rest.map((item) => item.to) }];
  });
}

/** Phone, office: the day's three screens stand in the bar; everything else opens from "Más". */
const OFFICE_MORE_KEY = '#mas';

function officePhoneItems(staff: NavItem[]): NavItem[] {
  const [daily, ...rest] = MORE.office;
  const more: NavItem = {
    to: OFFICE_MORE_KEY,
    label: 'Más',
    icon: Ellipsis,
    more: [...rest.flatMap(({ items }) => items), ...staff],
  };
  return [...(daily?.items ?? []), more];
}

/**
 * Phone: the screens that share the destination of `pathname`, shown as tabs on top of it;
 * null when it shares it with none (or on another area).
 */
export function sectionTabsFor(area: AppArea, pathname: string): NavItem[] | null {
  // The office has one bar on a phone: its screens are in the bar or under "Más", never tabs too.
  if (area === 'customer' || area === 'office') return null;
  const section = MORE[area].find(({ items }) => items.some((item) => item.to === pathname));
  return section && section.items.length > 1 ? section.items : null;
}

/** How each work area is called from inside itself and from the customer area. */
const WORK: Record<WorkArea, { own: NavItem; shortcut: NavItem }> = {
  office: {
    own: { to: AREA_HOME.office, label: 'Monitor', icon: MapIcon },
    shortcut: { to: AREA_HOME.office, label: 'Central', icon: MapIcon },
  },
  driver: {
    own: { to: AREA_HOME.driver, label: 'Reparto', icon: Bike },
    shortcut: { to: AREA_HOME.driver, label: 'Reparto', icon: Bike },
  },
  platform: {
    own: { to: AREA_HOME.platform, label: 'Distribuidoras', icon: Building2 },
    shortcut: { to: AREA_HOME.platform, label: 'Plataforma', icon: Building2 },
  },
};

export interface NavAccount {
  role: MemberRole | null;
  isPlatformAdmin: boolean;
}

/** Work areas this account may open, its job first. Shown as shortcuts in the customer area. */
export function workAreasOf({ role, isPlatformAdmin }: NavAccount): WorkArea[] {
  const jobArea = areaForRole(role);
  const areas: WorkArea[] = jobArea === 'customer' ? [] : [jobArea];
  return isPlatformAdmin ? [...areas, 'platform'] : areas;
}

/**
 * Destinations of the navigation of an area (PLAN 2.4): the same list feeds the bottom bar of
 * the phone and the side bar of the desktop. "Cuenta" always comes last. A link here is only a
 * shortcut: who may open what is decided by the guards and, for the data, by the rules.
 */
export function navItemsFor(
  area: AppArea,
  account: NavAccount,
  layout: NavLayout = 'desktop',
): NavItem[] {
  if (area !== 'customer') {
    const staff = area === 'office' && account.role === 'owner' ? [STAFF] : [];
    // The office starts with its own group (the monitor is its first screen).
    const home = area === 'office' ? [] : [WORK[area].own];
    if (area === 'office' && layout === 'phone') return [...officePhoneItems(staff), ACCOUNT];
    return [...home, ...moreOf(area, layout), ...staff, ACCOUNT];
  }
  const shortcuts = workAreasOf(account).map((workArea) => WORK[workArea].shortcut);
  return [...CUSTOMER, ...shortcuts, ACCOUNT].slice(0, MAX_NAV_ITEMS);
}
