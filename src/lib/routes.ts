import type { AppArea } from '@/domain/auth/access';

/** Every path of the app, written once. Visible paths are in Spanish, like the interface. */
export const ROUTES = {
  home: '/',
  signIn: '/ingresar',
  /** The same screen as `signIn` with other words: the first sign-in creates the account. */
  register: '/registro',
  terms: '/terminos',
  privacy: '/privacidad',
  cookies: '/cookies',
  contact: '/contacto',
  /** What Hornilla offers to a distributor, before signing up (PLAN 3.6). */
  forDistributors: '/para-distribuidoras',
  /** Public page of one distributor; build a real path with `distributorPath`. */
  distributor: '/d/:slug',
  /** The order form of one distributor (PLAN 4.2); only while ordering is open (`launch-switch`). */
  order: '/d/:slug/pedir',
  /** Sends a signed-in account to the area of its role. */
  appEntry: '/app',
  acceptTerms: '/aceptar-terminos',
  customerHome: '/inicio',
  customerOrders: '/pedidos',
  /** One order of the customer, with its confirmation and tracking (PLAN 4.2, 4.6). */
  customerOrder: '/pedidos/:orderId',
  /** The delivery addresses of the customer, with their pin on a map (PLAN 4.1). */
  customerAddresses: '/direcciones',
  account: '/cuenta',
  newDistributor: '/distribuidora/nueva',
  driverHome: '/reparto',
  /** The shift of the driver: open it, wait for the office, see the load it took (PLAN 5.1). */
  driverShift: '/reparto/jornada',
  /** The catalogue, read-only, for the driver (PLAN 3.1). */
  driverCatalog: '/reparto/catalogo',
  /** The promotions alive and scheduled, read-only, for the driver (PLAN 3.5). */
  driverPromotions: '/reparto/promociones',
  /** The vehicles and their capacity, read-only, for the driver (PLAN 3.3). */
  driverVehicles: '/reparto/vehiculos',
  officeHome: '/central',
  /** The orders in progress, the open order and the phone order: owner and dispatcher (PLAN 4.4, 4.5). */
  officeOrders: '/central/pedidos',
  /** The shifts waiting for approval and the drivers that are out (PLAN 5.1–5.2). */
  officeShifts: '/central/jornadas',
  /** One shift: the owner settles it; the dispatcher sees where it stands (PLAN 5.5). */
  officeShift: '/central/jornadas/:shiftId',
  /** The owner edits the public profile of the distributor (PLAN 2.11). */
  officeProfile: '/central/ficha',
  /** Products and prices: the owner edits them, the dispatcher reads them (PLAN 3.1). */
  officeCatalog: '/central/catalogo',
  /** Promotions: the owner and the dispatcher add, publish, extend and switch them off (PLAN 3.5). */
  officePromotions: '/central/promociones',
  /** Full and empty cylinders at the plant, with their history: owner and dispatcher (PLAN 3.4). */
  officeStock: '/central/stock',
  /** Vehicles and their capacity: the owner and the dispatcher edit them (PLAN 3.3). */
  officeVehicles: '/central/vehiculos',
  /** Figures of a day or a range: the owner with money, the dispatcher without (PLAN 8.1–8.2). */
  officeReports: '/central/reportes',
  /** The staff, the invitations and the helpers: owners only (PLAN 3.2). */
  officeStaff: '/central/personal',
  /** Receives an invitation link; the invitation travels in the fragment (`#d=…&c=…`). */
  join: '/unirme',
  platformHome: '/plataforma',
  /** One listing under review; build a real path with `platformListingPath`. */
  platformListing: '/plataforma/altas/:distributorId',
} as const;

const DISTRIBUTOR_PREFIX = '/d/';

/** Path of the public page of the distributor that owns `slug` (PLAN 2.5). */
export function distributorPath(slug: string): string {
  return `${DISTRIBUTOR_PREFIX}${encodeURIComponent(slug)}`;
}

/** The distributor an order screen is about travels as `?d=slug`: it is public, never personal. */
export const DISTRIBUTOR_PARAM = 'd';

/** What was chosen on the order form: product, way of buying and quantity, nothing personal. */
export const CART_PARAM = 'c';

/** Path of the order form of the distributor that owns `slug`; `cart` is what was chosen. */
export function orderPath(slug: string, cart?: string): string {
  const base = `${distributorPath(slug)}/pedir`;
  return cart ? `${base}?${CART_PARAM}=${encodeURIComponent(cart)}` : base;
}

/** Path of the list of the customer's orders at the distributor of `slug`. */
export function customerOrdersPath(slug: string): string {
  return `${ROUTES.customerOrders}?${DISTRIBUTOR_PARAM}=${encodeURIComponent(slug)}`;
}

/** Path of one order of the customer, at the distributor of `slug`. */
export function customerOrderPath(orderId: string, slug: string): string {
  const path = `${ROUTES.customerOrders}/${encodeURIComponent(orderId)}`;
  return `${path}?${DISTRIBUTOR_PARAM}=${encodeURIComponent(slug)}`;
}

/** Path of the office's page of one shift (PLAN 5.5). */
export function officeShiftPath(shiftId: string): string {
  return `${ROUTES.officeShifts}/${encodeURIComponent(shiftId)}`;
}

const LISTING_PREFIX = '/plataforma/altas/';

/** Path of the review of one listing in the platform panel (PLAN 2.11). */
export function platformListingPath(distributorId: string): string {
  return `${LISTING_PREFIX}${encodeURIComponent(distributorId)}`;
}

/**
 * Addresses that are one screen: the platform panel keeps its list (the pages loaded, where it
 * was scrolled) while a distributor is open beside it or over it, so moving between the two is
 * not a change of screen (`PageTransition` keys by this).
 */
export function screenKeyOf(pathname: string): string {
  return pathname.startsWith(LISTING_PREFIX) ? ROUTES.platformHome : pathname;
}

export const AREA_HOME: Record<AppArea, string> = {
  customer: ROUTES.customerHome,
  driver: ROUTES.driverHome,
  office: ROUTES.officeHome,
  platform: ROUTES.platformHome,
};

/** Told to the office home: the account has just founded this distributor (PLAN 2.2). */
export const JUST_FOUNDED_STATE = { justFounded: true } as const;

export function isJustFounded(state: unknown): boolean {
  return typeof state === 'object' && state !== null && 'justFounded' in state;
}

/** Query parameter that remembers where a visitor was going before being asked to sign in. */
export const RETURN_PARAM = 'desde';

const INTERNAL_PATH = /^\/(?![/\\])[^\\]*$/;
const FIRST_PRINTABLE_CODE = 0x20;
const DELETE_CODE = 0x7f;

function hasControlCharacter(text: string): boolean {
  return [...text].some((character) => {
    const code = character.charCodeAt(0);
    return code < FIRST_PRINTABLE_CODE || code === DELETE_CODE;
  });
}

/**
 * Accepts only a path inside this app. Anything that could leave the site (`//host`, `/\host`,
 * a scheme, control characters) is refused, so the parameter cannot be used to redirect a
 * person who has just signed in to somebody else's page.
 */
export function safeReturnPath(raw: string | null | undefined): string | null {
  if (!raw || !INTERNAL_PATH.test(raw) || hasControlCharacter(raw)) return null;
  const pathname = raw.split(/[?#]/)[0];
  const isAuthScreen = pathname === ROUTES.signIn || pathname === ROUTES.register;
  return isAuthScreen ? null : raw;
}

/** Path of the sign-in screen that returns to `from` afterwards. */
export function signInPathFrom(from: string): string {
  const target = safeReturnPath(from);
  if (target === null || target === ROUTES.home) return ROUTES.signIn;
  return `${ROUTES.signIn}?${RETURN_PARAM}=${encodeURIComponent(target)}`;
}

/**
 * `path` with the fragment of the address it came from (`#…`). The fragment rides beside
 * `desde`, never inside it: a query string reaches the server on a reload, a fragment never
 * does — and the code of an invitation travels in one (PLAN 3.2).
 */
export function withFragment(path: string, hash: string): string {
  if (hash === '' || hash === '#') return path;
  return `${path}${hash.startsWith('#') ? hash : `#${hash}`}`;
}

/**
 * Whether an address is `target` itself or the sign-in on its way to `target` (`?desde=`). What
 * a fragment held for `target` may be put back on; any other page must not show it.
 */
export function leadsTo(target: string, at: Pick<Location, 'pathname' | 'search'>): boolean {
  if (at.pathname === target) return true;
  if (at.pathname !== ROUTES.signIn) return false;
  const after = safeReturnPath(new URLSearchParams(at.search).get(RETURN_PARAM));
  return after?.split(/[?#]/)[0] === target;
}

/** Path of the "crear cuenta" screen that remembers where the visitor was going (PLAN 2.11). */
export function registerPathFrom(from: string | null | undefined): string {
  const target = safeReturnPath(from);
  if (target === null || target === ROUTES.home) return ROUTES.register;
  return `${ROUTES.register}?${RETURN_PARAM}=${encodeURIComponent(target)}`;
}

/** The pending step and the entry never are a destination of their own. */
const NOT_A_DESTINATION: readonly string[] = [ROUTES.acceptTerms, ROUTES.appEntry, ROUTES.home];

/**
 * Where an account was going when the pending step (accept the terms) stood in its way. It
 * travels in the navigation state, so the addresses of the steps stay clean and it lasts as long
 * as the tab (PLAN 2.11). Undefined when there is nowhere special to go.
 */
export function destinationState(from: string | null | undefined): { after: string } | undefined {
  const target = safeReturnPath(from);
  if (target === null || NOT_A_DESTINATION.includes(target.split(/[?#]/)[0] ?? '')) {
    return undefined;
  }
  return { after: target };
}

/** Reads what `destinationState` wrote, distrusting it like any other outside value. */
export function destinationOf(state: unknown): string | null {
  if (typeof state !== 'object' || state === null || !('after' in state)) return null;
  const { after } = state;
  return typeof after === 'string' ? (destinationState(after)?.after ?? null) : null;
}

export type TransitionDirection = 'forward' | 'back' | 'fade';

/** The two screens that list distributors: the page of one of them is their detail. */
const FINDER_SCREENS: readonly string[] = [ROUTES.home, ROUTES.customerHome];

/** Destinations of the navigation bar under an area home: siblings of it, not its details. */
const TAB_SCREENS: readonly string[] = [
  ROUTES.officeOrders,
  ROUTES.officeShifts,
  ROUTES.officeCatalog,
  ROUTES.officeStaff,
  ROUTES.officeReports,
  ROUTES.driverCatalog,
  ROUTES.driverShift,
];

function isDetailOf(child: string, parent: string): boolean {
  if (TAB_SCREENS.includes(child)) return false;
  if (child.startsWith(DISTRIBUTOR_PREFIX) && FINDER_SCREENS.includes(parent)) return true;
  const base = parent.endsWith('/') ? parent : `${parent}/`;
  return parent !== ROUTES.home && child.startsWith(base);
}

/**
 * Spatial hierarchy of motion-system §3: going into a detail slides forward, coming back slides
 * the other way, and moving between sibling screens (tabs) only cross-fades.
 */
export function transitionDirection(from: string, to: string): TransitionDirection {
  if (isDetailOf(to, from)) return 'forward';
  if (isDetailOf(from, to)) return 'back';
  return 'fade';
}
