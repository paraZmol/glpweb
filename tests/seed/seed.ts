// Deterministic seed for the Firebase emulators (PLAN 2.4c). Never for a real project.
//
//   npm run seed                      → loads it into emulators that are already running
//   import { seedEmulators } from …   → the same thing from Playwright or Vitest
//
// It writes with the security rules disabled (the emulator's admin access), which is how a
// suspended distributor, an expired trial and a platform admin can exist at all: none of them
// can be created from the app. Runs with plain `node` (type stripping), so it only imports
// packages and `./data.ts`.
import { pathToFileURL } from 'node:url';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, Timestamp, writeBatch } from 'firebase/firestore';
import { EMULATOR_HOST, EMULATOR_PROJECT_ID, emulatorPorts } from '../../scripts/lane-ports.mjs';
import {
  SEED_CREATED_AT,
  googleIdOf,
  SEED_DISTRIBUTORS,
  SEED_PRIVACY_VERSION,
  SEED_TERMS_VERSION,
  SEED_USERS,
  seedMovementIdOf,
  type SeedDistributor,
  type SeedOrder,
  type SeedUser,
} from './data.ts';

export interface SeedOptions {
  /** Must start with `demo-`: those ids can never reach a real Firebase project. */
  projectId?: string;
  /** Ports default to the lane in E2E_LANE (scripts/lane-ports.mjs). */
  firestorePort?: number;
  authPort?: number;
  /** Wipe Firestore and Auth of that emulator project first. Default true. */
  clear?: boolean;
}

export interface SeedSummary {
  projectId: string;
  users: number;
  distributors: number;
}

const DEFAULT_SCHEDULE = { days: [0, 1, 2, 3, 4, 5, 6], opensAt: '07:00', closesAt: '20:00' };
const DEFAULT_MAX_CYLINDERS_PER_ORDER = 3;

const createdAt = Timestamp.fromDate(new Date(SEED_CREATED_AT));
const stamps = { createdAt, updatedAt: createdAt };
const terms = { version: SEED_TERMS_VERSION, acceptedAt: createdAt };
const privacy = { version: SEED_PRIVACY_VERSION, acceptedAt: createdAt };

function founderOf(distributor: SeedDistributor): SeedUser {
  const founder = distributor.members.find((member) => member.role === 'owner');
  if (!founder) throw new Error(`Seed distributor ${distributor.id} has no owner`);
  return founder.user;
}

const SEED_TRIAL_DAYS = 30;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** A trial "still on" ends thirty days after the seed runs: it never goes stale in the repo. */
function trialEndOf(distributor: SeedDistributor): Date {
  if (distributor.trialEndsAt !== null) return new Date(distributor.trialEndsAt);
  return new Date(Date.now() + SEED_TRIAL_DAYS * MS_PER_DAY);
}

/**
 * Same condition as `isOpenToPublic` in src/domain/tenancy/listing.ts (this file imports no app
 * code): it may operate and its listing was approved.
 */
function takesOrders(distributor: SeedDistributor): boolean {
  if (!distributor.listingApproved) return false;
  if (distributor.status === 'active') return true;
  return distributor.status === 'trial' && trialEndOf(distributor) > new Date();
}

/** What anyone can read: no plan, no trial date, no account id (PLAN 2.9). */
function publicDocument(distributor: SeedDistributor) {
  return {
    name: distributor.name,
    slug: distributor.slug,
    contactPhone: distributor.contactPhone,
    whatsapp: distributor.contactPhone,
    addressLine: distributor.addressLine,
    plant: { ...distributor.plant },
    coverageRadiusKm: distributor.coverageRadiusKm,
    brandColor: distributor.brandColor,
    acceptingOrders: takesOrders(distributor),
    schedule: DEFAULT_SCHEDULE,
    maxCylindersPerOrder: DEFAULT_MAX_CYLINDERS_PER_ORDER,
    brands: [...distributor.brands],
    priceFromCents: distributor.priceFromCents,
    priceFromWeightKg: distributor.priceFromWeightKg,
    ...(distributor.complaintsBookUrl ? { complaintsBookUrl: distributor.complaintsBookUrl } : {}),
    ...(distributor.yapePlinPhone ? { yapePlinPhone: distributor.yapePlinPhone } : {}),
    currency: 'PEN',
    ...stamps,
  };
}

function controlDocument(distributor: SeedDistributor) {
  return {
    ownerUid: founderOf(distributor).uid,
    status: distributor.status,
    trialEndsAt: Timestamp.fromDate(trialEndOf(distributor)),
    listingApproved: distributor.listingApproved,
    ...(distributor.listingApproved
      ? { approvedAt: createdAt, approvedBy: SEED_USERS.admin.uid }
      : {}),
    // Copies of the public name and link, for the lists of the platform panel (PLAN 2.11).
    distributorName: distributor.name,
    slug: distributor.slug,
    ...stamps,
  };
}

function privateDocument(distributor: SeedDistributor) {
  const founder = founderOf(distributor);
  return {
    ownerUid: founder.uid,
    ownerName: founder.displayName,
    ownerPhone: founder.phone,
    ownerEmail: founder.email,
    plan: 'trial',
    taxId: distributor.taxId,
    legalName: distributor.legalName,
    hydrocarbonsRegistry: distributor.hydrocarbonsRegistry,
    terms,
    authorityDeclaredAt: createdAt,
    ...stamps,
  };
}

type Batch = ReturnType<typeof writeBatch>;
type Db = Parameters<typeof writeBatch>[0];

function writeDistributor(batch: Batch, db: Db, distributor: SeedDistributor) {
  const { id, slug } = distributor;
  batch.set(doc(db, `distributors/${id}`), publicDocument(distributor));
  batch.set(doc(db, `distributors/${id}/private/control`), controlDocument(distributor));
  batch.set(doc(db, `distributors/${id}/private/settings`), privateDocument(distributor));
  batch.set(doc(db, `slugs/${slug}`), { distributorId: id, createdAt });
  for (const { id: slot, ...product } of distributor.products) {
    batch.set(doc(db, `distributors/${id}/products/${slot}`), {
      ...product,
      currency: 'PEN',
      ...stamps,
    });
  }
  for (const { user, role } of distributor.members) {
    batch.set(doc(db, `distributors/${id}/members/${user.uid}`), {
      uid: user.uid,
      distributorId: id,
      role,
      active: true,
      displayName: user.displayName,
      distributorName: distributor.name,
      ...stamps,
    });
  }
}

/** Invitations and helpers (PLAN 3.2). Invitations are dated now: they last 7 days. */
function writeStaffExtras(batch: Batch, db: Db, distributor: SeedDistributor) {
  const { id } = distributor;
  const now = Timestamp.now();
  for (const invite of distributor.invites ?? []) {
    batch.set(doc(db, `distributors/${id}/invites/${invite.code}`), {
      role: invite.role,
      email: invite.email,
      distributorName: distributor.name,
      // The copies the app writes since PLAN §11 (2026-10-15): who invites and the colour.
      invitedByName: founderOf(distributor).displayName,
      brandColor: distributor.brandColor,
      status: 'pending',
      createdBy: founderOf(distributor).uid,
      createdAt: now,
      updatedAt: now,
    });
  }
  for (const { id: slot, ...helper } of distributor.helpers ?? []) {
    batch.set(doc(db, `distributors/${id}/helpers/${slot}`), { ...helper, ...stamps });
  }
  writePromotions(batch, db, distributor, now);
}

/** Live promotions (PLAN 3.5) with the price lock of their product, as the repository leaves them. */
function writePromotions(batch: Batch, db: Db, distributor: SeedDistributor, now: Timestamp) {
  const { id } = distributor;
  for (const promotion of distributor.promotions ?? []) {
    const endsAt = Timestamp.fromMillis(now.toMillis() + promotion.days * 86_400_000);
    batch.set(doc(db, `distributors/${id}/promotions/${promotion.id}`), {
      title: promotion.title,
      type: 'amountOff',
      amountCents: promotion.amountCents,
      productIds: [promotion.productId],
      saleMode: 'refill',
      startsAt: now,
      endsAt,
      active: true,
      maxUnitsPerOrder: 2,
      totalUnits: null,
      soldUnits: 0,
      conditions: '',
      createdBy: founderOf(distributor).uid,
      createdAt: now,
      updatedAt: now,
      switchedOffBy: null,
      switchedOffAt: null,
    });
    batch.update(doc(db, `distributors/${id}/products/${promotion.productId}`), {
      promotedUntil: endsAt,
    });
  }
}

/** Vehicles (PLAN 3.3), and the plant stock with the movement of its first count (PLAN 3.4). */
function writeFleetAndStock(batch: Batch, db: Db, distributor: SeedDistributor) {
  const { id } = distributor;
  for (const { id: slot, ...vehicle } of distributor.vehicles ?? []) {
    batch.set(doc(db, `distributors/${id}/vehicles/${slot}`), { ...vehicle, ...stamps });
  }
  const founder = founderOf(distributor);
  for (const { productId, full, empty } of distributor.plantStock ?? []) {
    const movementId = seedMovementIdOf(id, productId);
    batch.set(doc(db, `distributors/${id}/plantStock/${productId}`), {
      full,
      empty,
      lastMovementId: movementId,
      updatedAt: createdAt,
    });
    batch.set(doc(db, `distributors/${id}/stockMovements/${movementId}`), {
      kind: 'adjustment',
      productId,
      reason: 'count',
      note: null,
      fullDelta: full,
      emptyDelta: empty,
      fullAfter: full,
      emptyAfter: empty,
      authorUid: founder.uid,
      authorName: founder.displayName,
      createdAt,
    });
  }
}

const ORDER_STEPS = ['assigned', 'onTheWay', 'arrived', 'delivered'] as const;
const STEP_TIMESTAMP = {
  assigned: 'assignedAt',
  onTheWay: 'onTheWayAt',
  arrived: 'arrivedAt',
  delivered: 'deliveredAt',
} as const;
const MINUTE_MS = 60_000;

/**
 * `zoneOf` of src/domain/orders/contact.ts (this file runs in plain Node and cannot import the
 * domain): the centre of the hundredth-of-a-degree cell. The rules accept nothing else.
 */
const zoneOf = (point: { lat: number; lng: number }) => ({
  lat: (Math.floor(point.lat * 100) + 0.5) / 100,
  lng: (Math.floor(point.lng * 100) + 0.5) / 100,
});

/** The id of the n-th log entry of a seeded order: the shape of an automatic id. */
const seedEntryIdOf = (orderId: string, step: number) => `${orderId.slice(0, 18)}E${step}`;

/**
 * Orders (PLAN 4.3) as the repository leaves them: lines priced from the catalogue at list
 * price, the timestamp of every status reached, one log entry per change (one minute apart) and,
 * for an app order, the customer's live order.
 */
function writeOrders(batch: Batch, db: Db, distributor: SeedDistributor) {
  for (const order of distributor.orders ?? []) writeOrder(batch, db, distributor, order);
}

const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
/** Peru is UTC−5 all year: the day of the reports (src/domain/reports/report-day.ts). */
const PERU_OFFSET_MS = -5 * HOUR_MS;
/** A cancelled order of the history is cancelled this long after it was made. */
const CANCEL_AFTER_MINUTES = 6;

/** When an order was made: `SEED_CREATED_AT`, or its earlier day in Peru for the history. */
function madeAtOf(order: SeedOrder): Timestamp {
  const { history } = order;
  if (!history) return createdAt;
  const now = Date.now();
  const peruMidnight = Math.floor((now + PERU_OFFSET_MS) / DAY_MS) * DAY_MS - PERU_OFFSET_MS;
  return Timestamp.fromMillis(peruMidnight - history.daysAgo * DAY_MS + history.hour * HOUR_MS);
}

/** Minutes after the order of each step reached: one apart, or spread over the delivery time. */
function stepMinutesOf(order: SeedOrder): number[] {
  const after = order.history?.deliveredAfterMinutes;
  return after ? [2, 4, after - 2, after] : [1, 2, 3, 4];
}

function priceLines(distributor: SeedDistributor, order: SeedOrder) {
  const promotion = distributor.promotions?.find((p) => p.id === order.history?.promotionId);
  return order.lines.map(({ productId, saleMode, quantity }) => {
    const product = distributor.products.find((candidate) => candidate.id === productId);
    const price = saleMode === 'full' ? product?.fullPriceCents : product?.refillPriceCents;
    if (!product || typeof price !== 'number')
      throw new Error(`Seed order: no price for ${productId}`);
    const { brand, name, weightKg } = product;
    const off = promotion?.productId === productId ? promotion.amountCents : 0;
    return {
      productId,
      saleMode,
      quantity,
      brand,
      name,
      weightKg,
      listPriceCents: price,
      unitPriceCents: price - off,
      discountCents: off * quantity,
      promotionId: off > 0 && promotion ? promotion.id : null,
      promotionTitle: off > 0 && promotion ? promotion.title : null,
    };
  });
}

function paymentOf(order: SeedOrder, totalCents: number) {
  const method = order.history?.method ?? 'cash';
  if (order.status !== 'delivered') return null;
  if (method !== 'cash') return { method, amountCents: totalCents };
  if (order.paidWithCents === undefined) return null;
  return {
    method,
    amountCents: totalCents,
    paidWithCents: order.paidWithCents,
    changeCents: order.paidWithCents - totalCents,
  };
}

function writeOrder(batch: Batch, db: Db, distributor: SeedDistributor, order: SeedOrder) {
  const { id: d } = distributor;
  const lines = priceLines(distributor, order);
  const totalCents = lines.reduce((sum, line) => sum + line.unitPriceCents * line.quantity, 0);
  const madeAt = madeAtOf(order);
  const minutes = stepMinutesOf(order);
  const at = (step: number) =>
    Timestamp.fromMillis(madeAt.toMillis() + (minutes[step - 1] ?? step) * MINUTE_MS);
  const author = order.customer ?? order.takenBy?.user;
  if (!author) throw new Error(`Seed order ${order.id}: nobody placed it`);
  const steps = ORDER_STEPS.slice(
    0,
    ORDER_STEPS.indexOf(order.status as (typeof ORDER_STEPS)[number]) + 1,
  );
  const timestamps = Object.fromEntries(
    steps.map((step, index) => [STEP_TIMESTAMP[step], at(index + 1)]),
  );
  const cancelReason = order.history?.cancelReason ?? null;
  const cancelledAt = cancelReason
    ? Timestamp.fromMillis(madeAt.toMillis() + CANCEL_AFTER_MINUTES * MINUTE_MS)
    : null;
  const last = steps.length + (cancelReason ? 1 : 0);
  batch.set(doc(db, `distributors/${d}/orders/${order.id}`), {
    status: order.status,
    origin: order.customer ? 'app' : 'phone',
    customerUid: order.customer?.uid ?? null,
    zone: zoneOf(order.point),
    lines,
    currency: 'PEN',
    totalCents,
    outsideCoverage: false,
    promisedMinutes: order.promisedMinutes,
    driverUid: order.driver?.uid ?? null,
    shiftId: order.shift ?? null,
    createdBy: author.uid,
    createdAt: madeAt,
    updatedAt: cancelledAt ?? at(last),
    assignedAt: null,
    onTheWayAt: null,
    arrivedAt: null,
    deliveredAt: null,
    cancelledAt,
    ...timestamps,
    payment: paymentOf(order, totalCents),
    cancellation: cancelReason ? { reason: cancelReason } : null,
    lastEntryId: seedEntryIdOf(order.id, last),
  });
  // Who it is for lives apart (user, 2026-11-22): a driver reads it only while it carries the order.
  batch.set(doc(db, `distributors/${d}/orderContacts/${order.id}`), {
    customerUid: order.customer?.uid ?? null,
    customerName: order.customer?.displayName ?? order.contact?.name ?? '',
    customerPhone: order.customer?.phone ?? order.contact?.phone ?? '',
    address: { point: order.point, line: order.addressLine, reference: null },
    createdAt: madeAt,
  });
  writeOrderLog(batch, db, distributor, order, { madeAt, at, steps, cancelledAt });
  // The live order of a customer is its latest: the history of earlier days never is.
  if (order.customer && !order.history) {
    batch.set(doc(db, `distributors/${d}/liveOrders/${order.customer.uid}`), {
      orderId: order.id,
      updatedAt: createdAt,
    });
  }
}

interface OrderTimes {
  madeAt: Timestamp;
  at: (step: number) => Timestamp;
  steps: readonly (typeof ORDER_STEPS)[number][];
  cancelledAt: Timestamp | null;
}

/** One log entry per change, as the repository writes them. */
function writeOrderLog(
  batch: Batch,
  db: Db,
  distributor: SeedDistributor,
  order: SeedOrder,
  { madeAt, at, steps, cancelledAt }: OrderTimes,
) {
  const base = `distributors/${distributor.id}/orders/${order.id}/history`;
  const author = order.customer ?? order.takenBy?.user;
  const entry = { previousDriverUid: null, reason: null, note: null };
  batch.set(doc(db, `${base}/${seedEntryIdOf(order.id, 0)}`), {
    ...entry,
    from: null,
    to: 'pending',
    at: madeAt,
    byUid: author?.uid ?? '',
    byRole: order.customer ? 'customer' : (order.takenBy?.role ?? 'owner'),
    driverUid: null,
  });
  steps.forEach((step, index) => {
    const byDriver = step !== 'assigned';
    const by = byDriver ? order.driver : founderOf(distributor);
    batch.set(doc(db, `${base}/${seedEntryIdOf(order.id, index + 1)}`), {
      ...entry,
      from: index === 0 ? 'pending' : steps[index - 1],
      to: step,
      at: at(index + 1),
      byUid: by?.uid ?? '',
      byRole: byDriver ? 'driver' : 'owner',
      driverUid: order.driver?.uid ?? null,
    });
  });
  const reason = order.history?.cancelReason;
  if (!reason || !cancelledAt) return;
  // The customer cancels its own pending order; the office cancels any other with a reason.
  const byCustomer = reason === 'customerRequest' && order.customer !== null;
  batch.set(doc(db, `${base}/${seedEntryIdOf(order.id, 1)}`), {
    ...entry,
    reason,
    from: 'pending',
    to: 'cancelled',
    at: cancelledAt,
    byUid: byCustomer ? (order.customer?.uid ?? '') : SEED_USERS.dispatcherA.uid,
    byRole: byCustomer ? 'customer' : 'dispatcher',
    driverUid: null,
  });
}

/**
 * Shifts (PLAN 5.1–5.2) with the pointer of each driver naming its shift, as the repository
 * leaves them; the copies of the vehicle and the helper come from the seeded ones.
 */
function writeShifts(batch: Batch, db: Db, distributor: SeedDistributor) {
  const { id: d } = distributor;
  for (const shift of distributor.shifts ?? []) {
    const vehicle = distributor.vehicles?.find((candidate) => candidate.id === shift.vehicleId);
    const helper = distributor.helpers?.find((candidate) => candidate.id === shift.helperId);
    if (!vehicle) throw new Error(`Seed shift ${shift.id}: no vehicle ${shift.vehicleId}`);
    batch.set(doc(db, `distributors/${d}/shifts/${shift.id}`), {
      driverUid: shift.driver.uid,
      driverName: shift.driver.displayName,
      status: shift.status,
      vehicle: {
        vehicleId: vehicle.id,
        kind: vehicle.kind,
        name: vehicle.name,
        plate: vehicle.plate,
        capacityCylinders: vehicle.capacityCylinders,
      },
      helper: helper ? { helperId: helper.id, name: helper.name } : null,
      declaredLoad: shift.declaredLoad,
      approvedLoad: shift.approvedLoad,
      startOdometerKm: shift.startOdometerKm,
      decidedBy: shift.decidedBy?.uid ?? null,
      decidedAt: shift.decidedBy ? createdAt : null,
      rejectionNote: null,
      currentOrderId: shift.currentOrderId,
      soldLoad: shift.soldLoad ?? {},
      lastDeliveredOrderId: shift.lastDeliveredOrderId ?? null,
      endOdometerKm: shift.end?.odometerKm ?? null,
      endedBy: shift.end?.by.uid ?? null,
      endedAt: shift.end ? createdAt : null,
      ...stamps,
    });
    batch.set(doc(db, `distributors/${d}/driverShifts/${shift.driver.uid}`), {
      shiftId: shift.id,
      updatedAt: createdAt,
    });
    // One open shift per helper (PLAN 5.1): its pointer names the shift, like the driver's.
    if (helper) {
      batch.set(doc(db, `distributors/${d}/helperShifts/${helper.id}`), {
        shiftId: shift.id,
        updatedAt: createdAt,
      });
    }
  }
}

function writeProfiles(batch: Batch, db: Db, distributors: SeedDistributor[]) {
  for (const user of Object.values(SEED_USERS)) {
    if (!user.hasProfile) continue;
    const founded = distributors.filter((distributor) => founderOf(distributor).uid === user.uid);
    batch.set(doc(db, `users/${user.uid}`), {
      displayName: user.displayName,
      phone: user.phone,
      ownedDistributorIds: founded.map((distributor) => distributor.id),
      terms,
      privacy,
      ...stamps,
    });
    // The history of acceptances: every acceptance of a profile has its entry (PLAN 2.11).
    for (const [text, held] of Object.entries({ terms, privacy })) {
      const entryId = `${text}-${held.version}`;
      batch.set(doc(db, `users/${user.uid}/acceptances/${entryId}`), { document: text, ...held });
    }
  }
  batch.set(doc(db, `platformAdmins/${SEED_USERS.admin.uid}`), { createdAt });
}

/**
 * The launch switch of the rules (PLAN §11, 2026-12-05), open in the emulators so the order flows
 * can be tried; the real project opens it only with scripts/set-orders-open.mjs.
 */
function writePlatform(batch: Batch, db: Db) {
  batch.set(doc(db, 'platform/launch'), { ordersOpen: true, updatedAt: createdAt });
}

async function authRequest(authPort: number, method: string, path: string, body?: unknown) {
  const response = await fetch(`http://${EMULATOR_HOST}:${authPort}${path}`, {
    method,
    // `owner` is the emulator's admin bearer; it means nothing outside the emulator.
    headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    throw new Error(
      `Auth emulator ${method} ${path} → ${response.status} ${await response.text()}`,
    );
  }
}

/**
 * Accounts as Google sign-in leaves them (PLAN 2.1): linked to a Google id, without a password.
 * The id is fixed here so the session of a seeded account keeps the uid its documents use.
 */
async function seedAccounts(projectId: string, authPort: number, clear: boolean) {
  if (clear) await authRequest(authPort, 'DELETE', `/emulator/v1/projects/${projectId}/accounts`);
  const users = Object.values(SEED_USERS).map((user) => ({
    localId: user.uid,
    email: user.email,
    displayName: user.displayName,
    emailVerified: user.emailVerified,
    providerUserInfo: [
      {
        providerId: 'google.com',
        rawId: googleIdOf(user.email),
        email: user.email,
        displayName: user.displayName,
      },
    ],
  }));
  const importPath = `/identitytoolkit.googleapis.com/v1/projects/${projectId}/accounts:batchCreate`;
  await authRequest(authPort, 'POST', importPath, { users });
}

export async function seedEmulators(options: SeedOptions = {}): Promise<SeedSummary> {
  const projectId = options.projectId ?? EMULATOR_PROJECT_ID;
  const ports = emulatorPorts();
  const clear = options.clear ?? true;
  if (!projectId.startsWith('demo-')) {
    throw new Error(`Refusing to seed "${projectId}": only demo-* emulator projects are allowed`);
  }
  const distributors: SeedDistributor[] = Object.values(SEED_DISTRIBUTORS);
  const env = await initializeTestEnvironment({
    projectId,
    firestore: { host: EMULATOR_HOST, port: options.firestorePort ?? ports.firestore },
  });
  try {
    if (clear) await env.clearFirestore();
    await seedAccounts(projectId, options.authPort ?? ports.auth, clear);
    await env.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();
      const batch = writeBatch(db);
      for (const distributor of distributors) {
        writeDistributor(batch, db, distributor);
        writeStaffExtras(batch, db, distributor);
        writeFleetAndStock(batch, db, distributor);
        writeOrders(batch, db, distributor);
        writeShifts(batch, db, distributor);
      }
      writeProfiles(batch, db, distributors);
      writePlatform(batch, db);
      await batch.commit();
    });
  } finally {
    await env.cleanup();
  }
  return { projectId, users: Object.keys(SEED_USERS).length, distributors: distributors.length };
}

const isCommandLine =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isCommandLine) {
  seedEmulators({ projectId: process.env.SEED_PROJECT_ID })
    .then((summary) => {
      process.stdout.write(
        `Seeded ${summary.projectId}: ${summary.users} accounts, ${summary.distributors} distributors.\n` +
          'Every account signs in with Google: in the window of the emulator, pick it from the list.\n',
      );
    })
    .catch((error: unknown) => {
      process.stderr.write(
        `Seed failed. Are the emulators running (npm run emulators)?\n${String(error)}\n`,
      );
      process.exitCode = 1;
    });
}
