// Seed data for the emulators. EVERYTHING HERE IS INVENTED: the repository is public.
// Names are an initial and a role, e-mails use example.com, phones follow the fake pattern
// 9000000xx, coordinates are round grid points near a city centre (nobody's address).
//
// This file imports nothing so that plain `node` can run the seed (see seed.ts).

/**
 * The id "Google" gives a test account. Sign-in is with Google only (PLAN 2.1) and the Auth
 * emulator pretends Google's answer: an account is found again by this id, so deriving it from
 * the e-mail lets a test sign in knowing only the address. It means nothing outside the emulator.
 */
export const googleIdOf = (email: string) => `google-${email}`;

export type SeedRole = 'owner' | 'dispatcher' | 'driver';
export type SeedStatus = 'trial' | 'active' | 'pastDue' | 'suspended';

export interface SeedUser {
  uid: string;
  email: string;
  displayName: string;
  phone: string;
  /** False pretends a Google sign-in without a confirmed address (it should never happen). */
  emailVerified: boolean;
  /** False for an account that signed in but never got a profile (terms still pending). */
  hasProfile: boolean;
}

/**
 * A product of the catalogue (PLAN 3.1). Brands are invented ("Marca …"); prices are integer
 * cents in the range of a Lima refill with delivery (S/ 45–58 for 10 kg) and a full cylinder
 * 3 to 4 times that (docs/marketing/oferta-y-promociones.md §1).
 */
export interface SeedProduct {
  /** Slot, p00 … p29. */
  id: string;
  brand: string;
  brandColor: string | null;
  weightKg: number;
  name: string;
  refillPriceCents: number;
  /** Null: not sold with its container. */
  fullPriceCents: number | null;
  active: boolean;
  sortOrder: number;
}

const product = (
  id: string,
  sortOrder: number,
  brand: string,
  weightKg: number,
  prices: { refill: number; full?: number },
  options: { brandColor?: string; active?: boolean } = {},
): SeedProduct => ({
  id,
  brand,
  brandColor: options.brandColor ?? null,
  weightKg,
  name: `Balón ${weightKg} kg`,
  refillPriceCents: prices.refill,
  fullPriceCents: prices.full ?? null,
  active: options.active ?? true,
  sortOrder,
});

/** A vehicle (PLAN 3.3). Plates are invented and follow no real registration. */
export interface SeedVehicle {
  /** Slot, v00 … v29. */
  id: string;
  kind: 'motorcycle' | 'tricycle' | 'truck';
  name: string;
  plate: string | null;
  capacityCylinders: number;
  active: boolean;
}

/**
 * The plant stock of one product (PLAN 3.4), as a first physical count left it: the seed writes
 * the stock and its movement (`count`, by the founder) together, as the rules demand.
 */
export interface SeedPlantStock {
  productId: string;
  full: number;
  empty: number;
}

/**
 * The id of the movement that left the seeded stock of a product: the shape of an automatic id
 * (20 letters and digits), fixed so tests can name it.
 */
export const seedMovementIdOf = (distributorId: string, productId: string) =>
  `SeedMove${distributorId.slice(-1).toUpperCase()}${productId}`.padEnd(20, '0');

const vehicle = (
  id: string,
  kind: SeedVehicle['kind'],
  name: string,
  plate: string | null,
  capacityCylinders: number,
  active = true,
): SeedVehicle => ({ id, kind, name, plate, capacityCylinders, active });

export interface SeedDistributor {
  id: string;
  name: string;
  slug: string;
  status: SeedStatus;
  /** ISO date; `null` means "thirty days after the seed runs" (a trial that is still on). */
  trialEndsAt: string | null;
  /** Whether a platform admin approved its listing (PLAN 2.11). */
  listingApproved: boolean;
  /** Invented verification data; see `SEED_TAX_IDS` for how the RUC was made up. */
  taxId: string;
  legalName: string;
  hydrocarbonsRegistry: string;
  contactPhone: string;
  addressLine: string;
  plant: { lat: number; lng: number };
  coverageRadiusKm: number;
  brandColor: string;
  /**
   * Must agree with `products`: the brands on sale, the cheapest refill on sale and its weight
   * (`summarizeCatalog`).
   */
  brands: string[];
  priceFromCents: number | null;
  priceFromWeightKg: number | null;
  /** Link to its virtual complaints book (PLAN §11, 2026-10-15); invented, on example.com. */
  complaintsBookUrl?: string;
  /** The Yape/Plin number shown to customers (PLAN 5.6, user 2026-12-15); invented. */
  yapePlinPhone?: string;
  products: SeedProduct[];
  /** The first owner listed is the founder. */
  members: { user: SeedUser; role: SeedRole }[];
  /**
   * Invitations that wait (PLAN 3.2), created by the founder when the seed runs, so they are
   * inside their 7 days. `code` has the shape of an automatic id (20 letters and digits).
   */
  invites?: { code: string; role: SeedRole; email: string | null }[];
  /** Helpers (PLAN 3.2): people who go with a truck and never sign in. `id` is a slot. */
  helpers?: { id: string; name: string; active: boolean }[];
  vehicles?: SeedVehicle[];
  plantStock?: SeedPlantStock[];
  /**
   * Live promotions (PLAN 3.5), "S/ N menos" on the refill of one product, created by the founder
   * when the seed runs (they start then and last `days`); the product gets its price lock.
   */
  promotions?: SeedPromotion[];
  /** Orders (PLAN 4.3) with their whole log, as the repository leaves them. */
  orders?: SeedOrder[];
  /** Shifts of its drivers (PLAN 5.1–5.2), each with the driver's pointer naming it. */
  shifts?: SeedShift[];
}

/**
 * A driver's shift (PLAN 5.1–5.2, minimum brought forward on 2026-11-22). The copies of the
 * vehicle and the helper are taken from the seeded ones. An approved shift of the seed was let
 * out before the plant's first count: its departure is already inside the counted stock, so it
 * has no `shiftOut` movement (the tests that approve a shift write theirs).
 */
export interface SeedShift {
  id: string;
  driver: SeedUser;
  status: 'requested' | 'approved' | 'closing';
  vehicleId: string;
  helperId: string | null;
  declaredLoad: Record<string, number>;
  approvedLoad: Record<string, number> | null;
  startOdometerKm: number;
  /** Who approved it. */
  decidedBy: SeedUser | null;
  /** The last order given to it. */
  currentOrderId: string | null;
  /** Units delivered by product (PLAN 5.4), and the last order delivered; none by default. */
  soldLoad?: Record<string, number>;
  lastDeliveredOrderId?: string;
  /** Back at the plant (closing, PLAN 5.5): the arrival odometer, and who brought it back. */
  end?: { odometerKm: number; by: SeedUser };
}

/** The ids of the seeded shifts, so tests can name them (the shape of an automatic id). */
export const SEED_SHIFT_IDS = {
  /** The driver of A is out on the truck with a helper; the dispatcher approved less than declared. */
  approvedA: 'SeedShiftA0000000001',
  /** The driver of B asked to go out on the motorcycle and waits. */
  requestedB: 'SeedShiftB0000000001',
  /** The second driver of A is back with two delivered orders: the owner may settle it. */
  closingA: 'SeedShiftA0000000002',
} as const;

/**
 * An order (PLAN 4.3). Its lines are priced from `products` at list price when the seed runs;
 * every status it went through gets its log entry, one minute apart from `SEED_CREATED_AT`.
 * `id` has the shape of an automatic id.
 */
export interface SeedOrder {
  id: string;
  status: 'pending' | 'assigned' | 'onTheWay' | 'arrived' | 'delivered' | 'cancelled';
  /** An app order of this customer; null for a phone order taken by `takenBy`. */
  customer: SeedUser | null;
  takenBy?: { user: SeedUser; role: SeedRole };
  /** Name and phone the office typed, for a phone order. */
  contact?: { name: string; phone: string };
  driver: SeedUser | null;
  lines: { productId: string; saleMode: 'refill' | 'full'; quantity: number }[];
  point: { lat: number; lng: number };
  addressLine: string;
  /** promisedMinutesFor(plant, point) of the domain, written out: the seed imports no domain. */
  promisedMinutes: number;
  /** For a delivered order. */
  paidWithCents?: number;
  /** The shift it went out with, for an order with a driver. */
  shift?: string;
  /**
   * A finished order of an earlier day of the reports (PLAN 8.1): made that many days before the
   * day the seed runs, in Peru, at `hour`. Without it the order is made at `SEED_CREATED_AT`.
   */
  history?: SeedHistory;
}

/** When a finished order of the reports happened and how it ended. */
export interface SeedHistory {
  daysAgo: number;
  /** Hour of the day in Peru, 8–18. */
  hour: number;
  /** Delivered: minutes from the order to its delivery. */
  deliveredAfterMinutes?: number;
  /** Delivered: how it was paid (cash needs `paidWithCents` on the order). */
  method?: 'cash' | 'yape' | 'plin';
  /** Cancelled: the reason, never `other` (it would need a note). */
  cancelReason?: 'customerRequest' | 'noEmptyCylinder' | 'customerUnreachable' | 'outOfStock';
  /** Lines sold with the seeded promotion of their product. */
  promotionId?: string;
}

/** The ids of the seeded orders, so tests can name them. */
export const SEED_ORDER_IDS = {
  /** Delivered to the customer in A by its driver, paid in cash, not rated yet. */
  deliveredA: 'SeedOrderA0000000001',
  /** Taken by phone by the dispatcher of A; waits for a driver. */
  pendingPhoneA: 'SeedOrderA0000000002',
  /** Taken by phone by the owner of A; its driver has it. */
  assignedA: 'SeedOrderA0000000003',
  /** The customer's live order in B. */
  pendingB: 'SeedOrderB0000000001',
  /** Taken by phone in A and delivered by the second driver in its closing shift. */
  deliveredClosingA: 'SeedOrderA0000000004',
  deliveredClosingA2: 'SeedOrderA0000000005',
} as const;

export interface SeedPromotion {
  id: string;
  title: string;
  productId: string;
  amountCents: number;
  days: number;
}

/**
 * The invitation of A that waits: a driver, for any Google account with the link. Tests that
 * use it must reseed afterwards (it works once).
 */
export const SEED_INVITE_CODE = 'SeedInviteA000000001';

/** Versions of the terms and of the privacy policy every seeded profile accepted. */
export const SEED_TERMS_VERSION = '0.11';
export const SEED_PRIVACY_VERSION = '0.12';

const user = (key: string, displayName: string, phoneSuffix: string, emailVerified = true) => ({
  uid: `seed-${key}`,
  email: `${key}@example.com`,
  displayName,
  phone: `9000000${phoneSuffix}`,
  emailVerified,
  hasProfile: true,
});

export const SEED_USERS = {
  ownerA: user('owner-a', 'A. Dueña', '11'),
  dispatcherA: user('central-a', 'B. Central', '12'),
  driverA: user('repartidor-a', 'C. Repartidor', '13'),
  /** Second driver of A, back from a shift the owner has not settled yet (PLAN 5.5). */
  driverA2: user('repartidor-a2', 'O. Repartidora', '14'),
  ownerB: user('owner-b', 'D. Dueño', '21'),
  dispatcherB: user('central-b', 'E. Central', '22'),
  driverB: user('repartidor-b', 'F. Repartidora', '23'),
  ownerC: user('owner-c', 'G. Dueña', '31'),
  ownerD: user('owner-d', 'H. Dueño', '41'),
  /** Founder of E, the distributor that is still waiting for its review. */
  ownerE: user('owner-e', 'N. Dueña', '95'),
  /** Has a profile and no membership anywhere. */
  customer: user('cliente', 'I. Cliente', '51'),
  /** Platform admin: listed in /platformAdmins. */
  admin: user('admin', 'J. Plataforma', '61'),
  /**
   * A session without a confirmed e-mail. Google always confirms it, so no real account looks
   * like this: it is here to prove that the app and the rules give such a session nothing.
   * It is seeded WITH a profile (which the rules would never let it create) so that a refusal
   * can only come from the e-mail check, not from the missing profile.
   */
  unverified: user('sin-verificar', 'K. Nueva', '71', false),
  /** Account without a profile: what a first sign-in looks like. */
  noProfile: { ...user('sin-perfil', 'L. Reciente', '81'), hasProfile: false },
  /**
   * Verified, with a profile and no membership: the account the E2E of the sign-up of a
   * distributor founds with (PLAN 2.2). No other test may rely on what it owns.
   */
  founder: user('fundadora', 'M. Fundadora', '91'),
} as const satisfies Record<string, SeedUser>;

export const SEED_CREATED_AT = '2025-12-01T15:00:00Z';
const TRIAL_LONG_OVER = '2026-01-01T15:00:00Z';

/** Where a seeded customer "is": inside the coverage of A and B, outside C, D and E. */
export const SEED_CUSTOMER_LOCATION = { lat: -12.05, lng: -77.04 };

/**
 * Invented RUCs with a valid check digit, so the forms and the domain accept them. How they
 * were made: prefix `20` (company), seven zeros, one counting digit, and then the check digit
 * SUNAT's algorithm gives for those ten digits (weights 5 4 3 2 7 6 5 4 3 2, modulus 11, eleven
 * minus the remainder; 10 → 0, 11 → 1). `2000000000` → 1, `2000000001` → 0, `2000000002` → 8,
 * `2000000003` → 6, `2000000004` → 4. They are plainly test numbers: no real taxpayer number
 * has seven zeros in its identity part. `src/domain/tenancy/tax-id.test.ts` checks them.
 */
/** Ids of the finished orders of earlier days: the shape of an automatic id. */
export const seedHistoryIdOf = (n: number) => `SeedHistA${String(n).padStart(11, '0')}`;

type HistoryEnd =
  | { driver: SeedUser; after: number; method: 'cash'; paidWithCents: number }
  | { driver: SeedUser; after: number; method: 'yape' | 'plin' }
  | { cancelReason: NonNullable<SeedHistory['cancelReason']> };

/**
 * A finished order of A on an earlier day (PLAN 8.1), so the reports of the last week have
 * figures: taken by phone by the founder (no export test counts its log entries), or by app by
 * the owner of C (the seeded customer keeps its own list as the other tests expect it).
 */
function historyOrder(
  n: number,
  when: { daysAgo: number; hour: number; byApp?: boolean },
  line: { productId: string; saleMode: 'refill' | 'full'; quantity: number; promotionId?: string },
  end: HistoryEnd,
): SeedOrder {
  const isDelivered = 'driver' in end;
  const { promotionId, ...requested } = line;
  return {
    id: seedHistoryIdOf(n),
    status: isDelivered ? 'delivered' : 'cancelled',
    customer: when.byApp ? SEED_USERS.ownerC : null,
    ...(when.byApp
      ? {}
      : {
          takenBy: { user: SEED_USERS.ownerA, role: 'owner' as const },
          contact: { name: `V. Vecino ${n}`, phone: '900000056' },
        }),
    driver: isDelivered ? end.driver : null,
    lines: [requested],
    point: { lat: -12.03, lng: -77.05 },
    addressLine: `Calle Pasada ${n}`,
    // promisedMinutesFor(plant, point) of the domain for this point.
    promisedMinutes: 10,
    ...(isDelivered && end.method === 'cash' ? { paidWithCents: end.paidWithCents } : {}),
    history: {
      daysAgo: when.daysAgo,
      hour: when.hour,
      ...(isDelivered
        ? { deliveredAfterMinutes: end.after, method: end.method }
        : { cancelReason: end.cancelReason }),
      ...(promotionId ? { promotionId } : {}),
    },
  };
}

const { driverA: HA, driverA2: HA2 } = SEED_USERS;

/**
 * Six earlier days of A: 10 delivered (4 of them later than the 10 minutes promised) and 4
 * cancelled; cash, Yape and Plin; refills and full cylinders; one line with a promotion.
 */
export const SEED_HISTORY_A: SeedOrder[] = [
  historyOrder(
    1,
    { daysAgo: 1, hour: 9 },
    { productId: 'p00', saleMode: 'refill', quantity: 2 },
    { driver: HA, after: 6, method: 'cash', paidWithCents: 10000 },
  ),
  historyOrder(
    2,
    { daysAgo: 1, hour: 11, byApp: true },
    { productId: 'p01', saleMode: 'full', quantity: 1 },
    { driver: HA2, after: 14, method: 'yape' },
  ),
  historyOrder(
    3,
    { daysAgo: 1, hour: 15 },
    { productId: 'p00', saleMode: 'refill', quantity: 1 },
    { cancelReason: 'noEmptyCylinder' },
  ),
  historyOrder(
    4,
    { daysAgo: 2, hour: 10 },
    { productId: 'p02', saleMode: 'refill', quantity: 1 },
    { driver: HA, after: 8, method: 'plin' },
  ),
  historyOrder(
    5,
    { daysAgo: 2, hour: 12, byApp: true },
    { productId: 'p03', saleMode: 'refill', quantity: 1, promotionId: 'o00' },
    { driver: HA, after: 9, method: 'cash', paidWithCents: 20000 },
  ),
  historyOrder(
    6,
    { daysAgo: 2, hour: 17, byApp: true },
    { productId: 'p00', saleMode: 'refill', quantity: 1 },
    { cancelReason: 'customerRequest' },
  ),
  historyOrder(
    7,
    { daysAgo: 3, hour: 9 },
    { productId: 'p00', saleMode: 'refill', quantity: 3 },
    { driver: HA2, after: 9, method: 'cash', paidWithCents: 15000 },
  ),
  historyOrder(
    8,
    { daysAgo: 3, hour: 13 },
    { productId: 'p01', saleMode: 'refill', quantity: 1 },
    { driver: HA, after: 7, method: 'yape' },
  ),
  historyOrder(
    9,
    { daysAgo: 4, hour: 10, byApp: true },
    { productId: 'p00', saleMode: 'refill', quantity: 1 },
    { driver: HA, after: 12, method: 'cash', paidWithCents: 5000 },
  ),
  historyOrder(
    10,
    { daysAgo: 4, hour: 16 },
    { productId: 'p01', saleMode: 'refill', quantity: 1 },
    { cancelReason: 'customerUnreachable' },
  ),
  historyOrder(
    11,
    { daysAgo: 5, hour: 11 },
    { productId: 'p00', saleMode: 'full', quantity: 1 },
    { driver: HA2, after: 20, method: 'plin' },
  ),
  historyOrder(
    12,
    { daysAgo: 5, hour: 14 },
    { productId: 'p02', saleMode: 'refill', quantity: 2 },
    { driver: HA, after: 5, method: 'cash', paidWithCents: 10000 },
  ),
  historyOrder(
    13,
    { daysAgo: 6, hour: 10, byApp: true },
    { productId: 'p01', saleMode: 'refill', quantity: 2 },
    { driver: HA2, after: 11, method: 'yape' },
  ),
  historyOrder(
    14,
    { daysAgo: 6, hour: 18 },
    { productId: 'p03', saleMode: 'refill', quantity: 1 },
    { cancelReason: 'outOfStock' },
  ),
];

export const SEED_TAX_IDS = {
  a: '20000000001',
  b: '20000000010',
  c: '20000000028',
  d: '20000000036',
  e: '20000000044',
} as const;

/** Invented record numbers: only their shape resembles a record of the registry. */
const registryNumber = (counter: number) => `00000-074-00000${counter}`;

export const SEED_DISTRIBUTORS = {
  /** Healthy, paying. */
  a: {
    id: 'seed-dist-a',
    name: 'Gas Demo Norte',
    slug: 'gas-demo-norte',
    status: 'active',
    trialEndsAt: TRIAL_LONG_OVER,
    listingApproved: true,
    taxId: SEED_TAX_IDS.a,
    legalName: 'Gas Demo Norte S.A.C.',
    hydrocarbonsRegistry: registryNumber(1),
    contactPhone: '900000011',
    addressLine: 'Av. Ejemplo 100',
    plant: { lat: -12.04, lng: -77.04 },
    coverageRadiusKm: 5,
    brandColor: '#d9480f',
    brands: ['Marca Uno', 'Marca Dos'],
    priceFromCents: 3800,
    priceFromWeightKg: 5,
    complaintsBookUrl: 'https://example.com/libro-de-reclamaciones/gas-demo-norte',
    yapePlinPhone: '900000019',
    products: [
      product('p00', 0, 'Marca Uno', 10, { refill: 4800, full: 17500 }, { brandColor: '#1757d6' }),
      product('p01', 1, 'Marca Dos', 10, { refill: 5200, full: 18500 }, { brandColor: '#2f9e44' }),
      product('p02', 2, 'Marca Uno', 5, { refill: 3800 }, { brandColor: '#1757d6' }),
      product('p03', 3, 'Marca Uno', 45, { refill: 19000 }, { brandColor: '#1757d6' }),
      // Off sale: only the staff sees it.
      product('p04', 4, 'Marca Dos', 15, { refill: 7000 }, { active: false }),
    ],
    members: [
      { user: SEED_USERS.ownerA, role: 'owner' },
      { user: SEED_USERS.dispatcherA, role: 'dispatcher' },
      { user: SEED_USERS.driverA, role: 'driver' },
      { user: SEED_USERS.driverA2, role: 'driver' },
    ],
    invites: [{ code: SEED_INVITE_CODE, role: 'driver', email: null }],
    helpers: [
      { id: 'h00', name: 'P. Ayudante', active: true },
      { id: 'h01', name: 'Q. Ayudante', active: false },
    ],
    vehicles: [
      vehicle('v00', 'motorcycle', 'Moto roja', 'DEM-001', 3),
      vehicle('v01', 'truck', 'Camión 1', 'DEM-002', 120),
      vehicle('v02', 'tricycle', 'Trimoto vieja', null, 8, false),
    ],
    // p02 and p04 were never moved: they read as zero.
    plantStock: [
      { productId: 'p00', full: 40, empty: 12 },
      { productId: 'p01', full: 25, empty: 6 },
      { productId: 'p03', full: 4, empty: 1 },
    ],
    promotions: [{ id: 'o00', title: 'S/ 10 menos', productId: 'p03', amountCents: 1000, days: 7 }],
    orders: [
      {
        id: SEED_ORDER_IDS.deliveredA,
        status: 'delivered',
        customer: SEED_USERS.customer,
        driver: SEED_USERS.driverA,
        lines: [{ productId: 'p00', saleMode: 'refill', quantity: 2 }],
        point: SEED_CUSTOMER_LOCATION,
        addressLine: 'Calle Ejemplo 123',
        promisedMinutes: 9,
        paidWithCents: 10000,
        shift: SEED_SHIFT_IDS.approvedA,
      },
      {
        id: SEED_ORDER_IDS.pendingPhoneA,
        status: 'pending',
        customer: null,
        takenBy: { user: SEED_USERS.dispatcherA, role: 'dispatcher' },
        contact: { name: 'R. Vecina', phone: '900000052' },
        driver: null,
        lines: [
          { productId: 'p01', saleMode: 'full', quantity: 1 },
          { productId: 'p00', saleMode: 'refill', quantity: 1 },
        ],
        point: { lat: -12.03, lng: -77.04 },
        addressLine: 'Jr. Ficticio 45',
        promisedMinutes: 9,
      },
      {
        id: SEED_ORDER_IDS.assignedA,
        status: 'assigned',
        customer: null,
        takenBy: { user: SEED_USERS.ownerA, role: 'owner' },
        contact: { name: 'S. Bodega', phone: '900000053' },
        driver: SEED_USERS.driverA,
        lines: [{ productId: 'p03', saleMode: 'refill', quantity: 1 }],
        point: { lat: -12.04, lng: -77.05 },
        addressLine: 'Av. Inventada 300',
        promisedMinutes: 9,
        shift: SEED_SHIFT_IDS.approvedA,
      },
      {
        id: SEED_ORDER_IDS.deliveredClosingA,
        status: 'delivered',
        customer: null,
        takenBy: { user: SEED_USERS.dispatcherA, role: 'dispatcher' },
        contact: { name: 'T. Vecino', phone: '900000054' },
        driver: SEED_USERS.driverA2,
        lines: [{ productId: 'p00', saleMode: 'refill', quantity: 2 }],
        point: { lat: -12.035, lng: -77.045 },
        addressLine: 'Calle Imaginaria 12',
        promisedMinutes: 8,
        paidWithCents: 10000,
        shift: SEED_SHIFT_IDS.closingA,
      },
      {
        id: SEED_ORDER_IDS.deliveredClosingA2,
        status: 'delivered',
        customer: null,
        takenBy: { user: SEED_USERS.dispatcherA, role: 'dispatcher' },
        contact: { name: 'U. Vecina', phone: '900000055' },
        driver: SEED_USERS.driverA2,
        lines: [{ productId: 'p02', saleMode: 'refill', quantity: 1 }],
        point: { lat: -12.045, lng: -77.035 },
        addressLine: 'Pasaje Supuesto 7',
        promisedMinutes: 8,
        paidWithCents: 4000,
        shift: SEED_SHIFT_IDS.closingA,
      },
      ...SEED_HISTORY_A,
    ],
    shifts: [
      {
        id: SEED_SHIFT_IDS.approvedA,
        driver: SEED_USERS.driverA,
        status: 'approved',
        vehicleId: 'v01',
        helperId: 'h00',
        declaredLoad: { p00: 6, p01: 3, p03: 2 },
        approvedLoad: { p00: 6, p01: 2, p03: 2 },
        startOdometerKm: 48210,
        decidedBy: SEED_USERS.dispatcherA,
        currentOrderId: SEED_ORDER_IDS.assignedA,
        soldLoad: { p00: 2 },
        lastDeliveredOrderId: SEED_ORDER_IDS.deliveredA,
      },
      {
        id: SEED_SHIFT_IDS.closingA,
        driver: SEED_USERS.driverA2,
        status: 'closing',
        vehicleId: 'v00',
        helperId: null,
        declaredLoad: { p00: 2, p02: 1 },
        approvedLoad: { p00: 2, p02: 1 },
        startOdometerKm: 12040,
        decidedBy: SEED_USERS.ownerA,
        currentOrderId: SEED_ORDER_IDS.deliveredClosingA2,
        soldLoad: { p00: 2, p02: 1 },
        lastDeliveredOrderId: SEED_ORDER_IDS.deliveredClosingA2,
        end: { odometerKm: 12067, by: SEED_USERS.driverA2 },
      },
    ],
  },
  /** Healthy, paying; the "other distributor" of every isolation test. */
  b: {
    id: 'seed-dist-b',
    name: 'Gas Demo Sur',
    slug: 'gas-demo-sur',
    status: 'active',
    trialEndsAt: TRIAL_LONG_OVER,
    listingApproved: true,
    taxId: SEED_TAX_IDS.b,
    legalName: 'Gas Demo Sur E.I.R.L.',
    hydrocarbonsRegistry: registryNumber(2),
    contactPhone: '900000021',
    addressLine: 'Jr. Muestra 200',
    plant: { lat: -12.07, lng: -77.03 },
    coverageRadiusKm: 4,
    brandColor: '#0a7cff',
    brands: ['Marca Tres'],
    priceFromCents: 3650,
    priceFromWeightKg: 5,
    products: [
      product('p00', 0, 'Marca Tres', 10, { refill: 4950, full: 17900 }, { brandColor: '#c92a2a' }),
      product('p01', 1, 'Marca Tres', 5, { refill: 3650 }, { brandColor: '#c92a2a' }),
    ],
    members: [
      { user: SEED_USERS.ownerB, role: 'owner' },
      { user: SEED_USERS.dispatcherB, role: 'dispatcher' },
      { user: SEED_USERS.driverB, role: 'driver' },
    ],
    vehicles: [vehicle('v00', 'motorcycle', 'Moto azul', 'DEM-101', 3)],
    plantStock: [{ productId: 'p00', full: 30, empty: 9 }],
    orders: [
      {
        id: SEED_ORDER_IDS.pendingB,
        status: 'pending',
        customer: SEED_USERS.customer,
        driver: null,
        lines: [{ productId: 'p00', saleMode: 'refill', quantity: 1 }],
        point: SEED_CUSTOMER_LOCATION,
        addressLine: 'Calle Ejemplo 123',
        promisedMinutes: 13,
      },
    ],
    shifts: [
      {
        id: SEED_SHIFT_IDS.requestedB,
        driver: SEED_USERS.driverB,
        status: 'requested',
        vehicleId: 'v00',
        helperId: null,
        declaredLoad: { p00: 3 },
        approvedLoad: null,
        startOdometerKm: 1500,
        decidedBy: null,
        currentOrderId: null,
      },
    ],
  },
  /** Suspended by the platform: read-only, and no longer readable by visitors. */
  c: {
    id: 'seed-dist-c',
    name: 'Gas Demo Suspendida',
    slug: 'gas-demo-suspendida',
    status: 'suspended',
    trialEndsAt: TRIAL_LONG_OVER,
    listingApproved: true,
    taxId: SEED_TAX_IDS.c,
    legalName: 'Gas Demo Suspendida S.A.C.',
    hydrocarbonsRegistry: registryNumber(3),
    contactPhone: '900000031',
    addressLine: 'Calle Prueba 300',
    plant: { lat: -12.2, lng: -76.9 },
    coverageRadiusKm: 3,
    brandColor: '#5c6770',
    brands: [],
    priceFromCents: null,
    priceFromWeightKg: null,
    products: [],
    members: [{ user: SEED_USERS.ownerC, role: 'owner' }],
  },
  /**
   * Still `trial`, but the trial ended: read-only. Seeded as already unlisted (its public
   * `acceptingOrders` is false), which is how it looks once its staff opened the panel.
   */
  d: {
    id: 'seed-dist-d',
    name: 'Gas Demo Prueba Vencida',
    slug: 'gas-demo-prueba-vencida',
    status: 'trial',
    trialEndsAt: '2026-01-15T15:00:00Z',
    listingApproved: true,
    taxId: SEED_TAX_IDS.d,
    legalName: 'Gas Demo Prueba Vencida S.A.C.',
    hydrocarbonsRegistry: registryNumber(4),
    contactPhone: '900000041',
    addressLine: 'Pasaje Demo 400',
    plant: { lat: -11.9, lng: -77.1 },
    coverageRadiusKm: 3,
    brandColor: '#2f9e44',
    brands: [],
    priceFromCents: null,
    priceFromWeightKg: null,
    products: [],
    members: [{ user: SEED_USERS.ownerD, role: 'owner' }],
  },
  /**
   * Just founded and waiting for its review (PLAN 2.11): on a running trial, not approved, so
   * it takes no orders and visitors cannot read it. Its plant is far from every other one.
   */
  e: {
    id: 'seed-dist-e',
    name: 'Gas Demo En Revisión',
    slug: 'gas-demo-en-revision',
    status: 'trial',
    trialEndsAt: null,
    listingApproved: false,
    taxId: SEED_TAX_IDS.e,
    legalName: 'Gas Demo En Revisión S.A.C.',
    hydrocarbonsRegistry: registryNumber(5),
    contactPhone: '900000095',
    addressLine: 'Av. Ensayo 500',
    plant: { lat: -13.5, lng: -72 },
    coverageRadiusKm: 3,
    brandColor: '#7048e8',
    brands: [],
    priceFromCents: null,
    priceFromWeightKg: null,
    products: [],
    members: [{ user: SEED_USERS.ownerE, role: 'owner' }],
  },
} as const satisfies Record<string, SeedDistributor>;
