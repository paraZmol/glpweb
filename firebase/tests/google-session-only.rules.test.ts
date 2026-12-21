// PLAN §11 (2026-10-14): every read and write of the data of an account or of a distributor
// demands a session that came in through Google with a verified e-mail — the account's own
// profile, addresses and history, the founding of a distributor, its private documents, its
// members, the edit of its public profile, and everything a platform admin does.
//
// Each case runs twice over the same seeded world: with a Google session it goes through, which
// proves the case is well formed; with any other kind of session on the SAME account — one that
// already has a profile and a distributor — it is refused.
import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  collectionGroup,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { CATALOG_QUERY_LIMIT } from '../../src/domain/catalog/constants';
import { BLOCKED_CUSTOMERS_QUERY_LIMIT } from '../../src/domain/customers/blocking';
import { CUSTOMERS_QUERY_LIMIT } from '../../src/domain/customers/customer-book';
import { RATINGS_QUERY_LIMIT } from '../../src/domain/orders/rating';
import { PROMOTIONS_QUERY_LIMIT } from '../../src/domain/pricing/constants';
import { HELPERS_QUERY_LIMIT, INVITES_QUERY_LIMIT } from '../../src/domain/staff/constants';
import { MOVEMENTS_QUERY_LIMIT } from '../../src/domain/stock/constants';
import { DAY_SUMMARY_VERSION, MAX_REPORT_RANGE_DAYS } from '../../src/domain/reports/constants';
import { summarizeOperation } from '../../src/domain/reports/operations';
import { addDays, reportDayOf } from '../../src/domain/reports/report-day';
import { summarizeSales } from '../../src/domain/reports/sales';
import { MAX_ACCEPTANCE_ENTRIES, TERMS_VERSION } from '../../src/domain/legal/versions';
import {
  MAX_ADDRESSES_PER_USER,
  MEMBERS_QUERY_LIMIT,
  MEMBERSHIPS_QUERY_LIMIT,
  PENDING_LISTINGS_LIMIT,
} from '../../src/domain/tenancy/constants';
import {
  ADMIN_UID,
  addressDoc,
  adjustStock,
  anonymous,
  createEnv,
  daysFromNow,
  CUSTOMER_UID,
  type Db,
  DISTRIBUTOR_NAME,
  editIdentity,
  entryPath,
  foundDistributor,
  helperDoc,
  helperPath,
  INVITE_CODE,
  inviteDoc,
  invitePath,
  joinWith,
  leaveNote,
  newDistributorId,
  OTHER_INVITE_CODE,
  productDoc,
  productPath,
  promotionDoc,
  promotionPath,
  reviewPath,
  revokeInvite,
  seedDoc,
  seedInvite,
  seedWorld,
  signedInAnonymously,
  unverified,
  vehicleDoc,
  vehiclePath,
  verified,
  verifiedThrough,
  WORLD,
} from './helpers';
import {
  contactPath,
  entryId as orderEntryId,
  entryPath as orderEntryPath,
  line,
  moveOrder,
  newOrder,
  newRating,
  orderId,
  orderPath,
  phoneOrder,
  placeOrder,
  ratingPath,
  seedOrder,
  seedShiftOf,
  shiftOf,
  storedOrder,
} from './order-helpers';
import {
  approveShift,
  helperPointerPath,
  odometerPath,
  openShift,
  pointerPath,
  seedFleet,
  seedShift,
  settlementPath,
  shiftId,
  shiftPath,
  storedShift,
} from './shift-helpers';

import { customerPath, officeCard, seedCard, seedCarried } from './customer-helpers';

let env: RulesTestEnvironment;
const OWNER = 'owner-a';
const A = WORLD.a.d;
const PENDING = WORLD.pending.d;
const AT = Timestamp.fromDate(new Date('2026-02-01T12:00:00Z'));
const stamp = { updatedAt: serverTimestamp() };

beforeAll(async () => {
  env = await createEnv('google-session-only');
});

// The founder of A, with an address and a line of its history of acceptances.
beforeEach(async () => {
  await env.clearFirestore();
  await seedWorld(env);
  await seedDoc(env, `users/${OWNER}/addresses/a0`, addressDoc({ createdAt: AT, updatedAt: AT }));
  await seedDoc(env, entryPath(OWNER, 'terms'), {
    document: 'terms',
    version: TERMS_VERSION,
    acceptedAt: AT,
  });
  await seedDoc(
    env,
    productPath(A, 'p00'),
    productDoc({ active: false, createdAt: AT, updatedAt: AT }),
  );
  await seedInvite(env, A, INVITE_CODE);
  await seedDoc(env, vehiclePath(A, 'v00'), vehicleDoc({ createdAt: AT, updatedAt: AT }));
});

afterAll(async () => {
  await env.cleanup();
});

type Case = [string, string, (db: Db) => Promise<unknown>];

const settingsOf = (db: Db, d: string) => doc(db, `distributors/${d}/private/settings`);
const controlOf = (db: Db, d: string) => doc(db, `distributors/${d}/private/control`);

/** The account's own data. */
const OWN: Case[] = [
  ['read its profile', OWNER, (db) => getDoc(doc(db, `users/${OWNER}`))],
  [
    'edit its profile',
    OWNER,
    (db) => updateDoc(doc(db, `users/${OWNER}`), { displayName: 'B. Persona', ...stamp }),
  ],
  ['read an address', OWNER, (db) => getDoc(doc(db, `users/${OWNER}/addresses/a0`))],
  [
    'list its addresses',
    OWNER,
    (db) =>
      getDocs(query(collection(db, `users/${OWNER}/addresses`), limit(MAX_ADDRESSES_PER_USER))),
  ],
  ['save an address', OWNER, (db) => setDoc(doc(db, `users/${OWNER}/addresses/a1`), addressDoc())],
  [
    'edit an address',
    OWNER,
    (db) => updateDoc(doc(db, `users/${OWNER}/addresses/a0`), { label: 'Trabajo', ...stamp }),
  ],
  ['delete an address', OWNER, (db) => deleteDoc(doc(db, `users/${OWNER}/addresses/a0`))],
  ['read its history', OWNER, (db) => getDoc(doc(db, entryPath(OWNER, 'terms')))],
  [
    'list its history',
    OWNER,
    (db) =>
      getDocs(query(collection(db, `users/${OWNER}/acceptances`), limit(MAX_ACCEPTANCE_ENTRIES))),
  ],
  [
    'find its memberships',
    OWNER,
    (db) =>
      getDocs(
        query(
          collectionGroup(db, 'members'),
          where('uid', '==', OWNER),
          limit(MEMBERSHIPS_QUERY_LIMIT),
        ),
      ),
  ],
];

/** What the owner does with its distributor. */
const DISTRIBUTOR: Case[] = [
  [
    'found another distributor (link included)',
    OWNER,
    (db) => foundDistributor(db, { d: newDistributorId('Fresh'), uid: OWNER, slug: 'gas-fresca' }),
  ],
  ['read its control document', OWNER, (db) => getDoc(controlOf(db, A))],
  ['read its private settings', OWNER, (db) => getDoc(settingsOf(db, A))],
  [
    'edit its private settings',
    OWNER,
    (db) => updateDoc(settingsOf(db, A), { ownerName: 'B. Persona', ...stamp }),
  ],
  [
    'edit its public profile',
    OWNER,
    (db) => updateDoc(doc(db, `distributors/${A}`), { brandColor: '#0a7cff', ...stamp }),
  ],
  [
    'edit its phone and send the listing back to review',
    OWNER,
    (db) => editIdentity(db, A, { contactPhone: '900000003' }),
  ],
  [
    'read its unlisted public profile',
    'owner-pending',
    (db) => getDoc(doc(db, `distributors/${PENDING}`)),
  ],
  [
    'read its own member document',
    OWNER,
    (db) => getDoc(doc(db, `distributors/${A}/members/${OWNER}`)),
  ],
  [
    'list the staff',
    OWNER,
    (db) => getDocs(query(collection(db, `distributors/${A}/members`), limit(MEMBERS_QUERY_LIMIT))),
  ],
  [
    'refresh its copy of the name',
    OWNER,
    (db) =>
      updateDoc(doc(db, `distributors/${A}/members/${OWNER}`), {
        distributorName: DISTRIBUTOR_NAME,
        ...stamp,
      }),
  ],
  [
    'deactivate a driver',
    OWNER,
    (db) => updateDoc(doc(db, `distributors/${A}/members/driver-a`), { active: false, ...stamp }),
  ],
  [
    'list its whole catalogue (PLAN 3.1)',
    OWNER,
    (db) =>
      getDocs(query(collection(db, `distributors/${A}/products`), limit(CATALOG_QUERY_LIMIT))),
  ],
  ['read a product off sale', OWNER, (db) => getDoc(doc(db, productPath(A, 'p00')))],
  // PLAN 3.2: staff, invitations, helpers and the note of the platform.
  [
    'invite a driver',
    OWNER,
    (db) => setDoc(doc(db, invitePath(A, OTHER_INVITE_CODE)), inviteDoc()),
  ],
  [
    'list its invitations',
    OWNER,
    (db) => getDocs(query(collection(db, `distributors/${A}/invites`), limit(INVITES_QUERY_LIMIT))),
  ],
  ['revoke an invitation', OWNER, (db) => revokeInvite(db, A, INVITE_CODE, OWNER)],
  [
    'make a driver a dispatcher',
    OWNER,
    (db) =>
      updateDoc(doc(db, `distributors/${A}/members/driver-a`), { role: 'dispatcher', ...stamp }),
  ],
  [
    'list its helpers',
    OWNER,
    (db) => getDocs(query(collection(db, `distributors/${A}/helpers`), limit(HELPERS_QUERY_LIMIT))),
  ],
  ['add a helper', OWNER, (db) => setDoc(doc(db, helperPath(A, 'h01')), helperDoc())],
  ['read the note of the platform', OWNER, (db) => getDoc(doc(db, reviewPath(A)))],
  [
    'read an invitation it was sent',
    CUSTOMER_UID,
    (db) => getDoc(doc(db, invitePath(A, INVITE_CODE))),
  ],
  [
    'join a distributor with an invitation',
    CUSTOMER_UID,
    (db) => joinWith(db, { d: A, code: INVITE_CODE, uid: CUSTOMER_UID }),
  ],
  ['add a product', OWNER, (db) => setDoc(doc(db, productPath(A, 'p01')), productDoc())],
  // PLAN 3.3 and 3.4: vehicles and the plant stock.
  ['read a vehicle (a driver)', 'driver-a', (db) => getDoc(doc(db, vehiclePath(A, 'v00')))],
  [
    'add a vehicle as the dispatcher',
    'dispatcher-a',
    (db) => setDoc(doc(db, vehiclePath(A, 'v01')), vehicleDoc()),
  ],
  [
    'change the capacity of a vehicle',
    OWNER,
    (db) => updateDoc(doc(db, vehiclePath(A, 'v00')), { capacityCylinders: 4, ...stamp }),
  ],
  [
    'list the movements of the plant stock as the dispatcher',
    'dispatcher-a',
    (db) =>
      getDocs(
        query(collection(db, `distributors/${A}/stockMovements`), limit(MOVEMENTS_QUERY_LIMIT)),
      ),
  ],
  [
    'adjust the plant stock',
    OWNER,
    (db) => adjustStock(db, { before: { full: 0, empty: 0 }, fullDelta: 5, emptyDelta: 0 }),
  ],
  [
    'add a product as the dispatcher',
    'dispatcher-a',
    (db) => setDoc(doc(db, productPath(A, 'p02')), productDoc()),
  ],
  [
    'change a price',
    OWNER,
    (db) => updateDoc(doc(db, productPath(A, 'p00')), { refillPriceCents: 5400, ...stamp }),
  ],
  // PLAN 3.5: promotions.
  ['add a promotion', OWNER, (db) => setDoc(doc(db, promotionPath(A, 'o01')), promotionDoc())],
  [
    'list every promotion slot, unpublished included',
    'driver-a',
    (db) =>
      getDocs(query(collection(db, `distributors/${A}/promotions`), limit(PROMOTIONS_QUERY_LIMIT))),
  ],
  [
    'switch off a promotion',
    OWNER,
    async (db) => {
      await seedDoc(env, promotionPath(A, 'o02'), {
        ...promotionDoc({ startsAt: AT, createdAt: AT, updatedAt: AT }),
        endsAt: daysFromNow(3),
      });
      return updateDoc(doc(db, promotionPath(A, 'o02')), {
        active: false,
        switchedOffBy: OWNER,
        switchedOffAt: serverTimestamp(),
        ...stamp,
      });
    },
  ],
  [
    'close the public profile of a distributor that cannot take orders (a driver)',
    'driver-expired',
    async (db) => {
      await seedDoc(env, `distributors/${WORLD.expired.d}`, {
        ...(await publicProfileOf(WORLD.expired.d)),
        acceptingOrders: true,
      });
      return updateDoc(doc(db, `distributors/${WORLD.expired.d}`), {
        acceptingOrders: false,
        ...stamp,
      });
    },
  ],
];

/** What only a platform admin does. */
const PLATFORM: Case[] = [
  [
    'read its own admin document',
    ADMIN_UID,
    (db) => getDoc(doc(db, `platformAdmins/${ADMIN_UID}`)),
  ],
  [
    'list the listings waiting for review',
    ADMIN_UID,
    (db) =>
      getDocs(
        query(
          collectionGroup(db, 'private'),
          where('listingApproved', '==', false),
          limit(PENDING_LISTINGS_LIMIT),
        ),
      ),
  ],
  ['read the private settings of a distributor', ADMIN_UID, (db) => getDoc(settingsOf(db, A))],
  [
    'read an unlisted public profile',
    ADMIN_UID,
    (db) => getDoc(doc(db, `distributors/${PENDING}`)),
  ],
  [
    'read the history of another account',
    ADMIN_UID,
    (db) => getDoc(doc(db, entryPath(OWNER, 'terms'))),
  ],
  ['leave a note for an owner', ADMIN_UID, (db) => leaveNote(db, PENDING, 'Revisa el RUC.')],
  [
    'suspend a distributor',
    ADMIN_UID,
    (db) => {
      const batch = writeBatch(db);
      batch.update(controlOf(db, A), { status: 'suspended', ...stamp });
      batch.update(doc(db, `distributors/${A}`), { acceptingOrders: false, ...stamp });
      return batch.commit();
    },
  ],
];

async function publicProfileOf(d: string): Promise<Record<string, unknown>> {
  let data: Record<string, unknown> = {};
  await env.withSecurityRulesDisabled(async (context) => {
    data = (await getDoc(doc(context.firestore(), `distributors/${d}`))).data() ?? {};
  });
  return data;
}

/** PLAN 4.3: orders, their log and the live order of a customer. */
const ON_SALE = line({ productId: 'p03' });
const seedOnSale = () =>
  seedDoc(env, productPath(A, 'p03'), productDoc({ createdAt: AT, updatedAt: AT }));
const ORDER = orderId('google');
const ORDERS: Case[] = [
  [
    'place an order from the app',
    CUSTOMER_UID,
    async (db) => {
      await seedOnSale();
      return placeOrder(db, { order: newOrder(CUSTOMER_UID, { lines: [ON_SALE] }) });
    },
  ],
  [
    'take an order by phone',
    OWNER,
    async (db) => {
      await seedOnSale();
      return placeOrder(db, { order: phoneOrder(OWNER, { lines: [ON_SALE] }) });
    },
  ],
  [
    'read its order',
    CUSTOMER_UID,
    async (db) => {
      await seedOrder(env, ORDER, storedOrder('pending'));
      return getDoc(doc(db, orderPath(A, ORDER)));
    },
  ],
  [
    'read the log of its order',
    CUSTOMER_UID,
    async (db) => {
      await seedOrder(env, ORDER, storedOrder('pending'));
      return getDoc(doc(db, orderEntryPath(A, ORDER, orderEntryId('seeded'))));
    },
  ],
  [
    'read the log of the order it carries (a driver)',
    'driver-a',
    async (db) => {
      await seedOrder(env, ORDER, storedOrder('assigned'));
      return getDoc(doc(db, orderEntryPath(A, ORDER, orderEntryId('seeded'))));
    },
  ],
  [
    'read the contact of its order',
    CUSTOMER_UID,
    async (db) => {
      await seedOrder(env, ORDER, storedOrder('pending'));
      return getDoc(doc(db, contactPath(A, ORDER)));
    },
  ],
  [
    'read the contact of the order it carries (a driver)',
    'driver-a',
    async (db) => {
      await seedOrder(env, ORDER, storedOrder('assigned'));
      return getDoc(doc(db, contactPath(A, ORDER)));
    },
  ],
  [
    'list the contacts of its orders',
    CUSTOMER_UID,
    async (db) => {
      await seedOrder(env, ORDER, storedOrder('pending'));
      const mine = where('customerUid', '==', CUSTOMER_UID);
      return getDocs(query(collection(db, `distributors/${A}/orderContacts`), mine, limit(20)));
    },
  ],
  [
    'read the orders it carries (a driver)',
    'driver-a',
    async (db) => {
      await seedOrder(env, ORDER, storedOrder('assigned'));
      const carried = where('driverUid', '==', 'driver-a');
      return getDocs(query(collection(db, `distributors/${A}/orders`), carried, limit(20)));
    },
  ],
  [
    'cancel its pending order',
    CUSTOMER_UID,
    async (db) => {
      await seedOrder(env, ORDER, storedOrder('pending'));
      const cancellation = { reason: 'customerRequest' };
      return moveOrder(db, {
        id: ORDER,
        patch: { status: 'cancelled', cancelledAt: serverTimestamp(), cancellation },
        entry: {
          from: 'pending',
          to: 'cancelled',
          at: serverTimestamp(),
          byUid: CUSTOMER_UID,
          byRole: 'customer',
          driverUid: null,
          previousDriverUid: null,
          reason: 'customerRequest',
          note: null,
        },
      });
    },
  ],
  [
    'mark the order it carries on the way (a driver)',
    'driver-a',
    async (db) => {
      await seedOrder(env, ORDER, storedOrder('assigned'));
      return moveOrder(db, {
        id: ORDER,
        patch: { status: 'onTheWay', onTheWayAt: serverTimestamp() },
        entry: {
          from: 'assigned',
          to: 'onTheWay',
          at: serverTimestamp(),
          byUid: 'driver-a',
          byRole: 'driver',
          driverUid: 'driver-a',
          previousDriverUid: null,
          reason: null,
          note: null,
        },
      });
    },
  ],
];

/** PLAN 4.5 and 5.1–5.2 (minimum brought forward on 2026-11-22): shifts and accepting orders. */
const SHIFT = shiftId('google');
const waitingShift = () =>
  seedShift(
    env,
    SHIFT,
    storedShift('driver-a', { status: 'requested', approvedLoad: null, decidedAt: null }),
  );
const SHIFTS: Case[] = [
  [
    'open its shift (a driver)',
    'driver-a',
    async (db) => {
      await seedFleet(env);
      return openShift(db);
    },
  ],
  [
    'read its shift (a driver)',
    'driver-a',
    async (db) => {
      await waitingShift();
      return getDoc(doc(db, shiftPath(A, SHIFT)));
    },
  ],
  [
    'read which is its latest shift (a driver)',
    'driver-a',
    async (db) => {
      await waitingShift();
      return getDoc(doc(db, pointerPath(A, 'driver-a')));
    },
  ],
  [
    'approve a departure',
    OWNER,
    async (db) => {
      await seedFleet(env);
      await waitingShift();
      return approveShift(db, { id: SHIFT });
    },
  ],
  [
    'reject a departure',
    OWNER,
    async (db) => {
      await waitingShift();
      return updateDoc(doc(db, shiftPath(A, SHIFT)), {
        status: 'rejected',
        rejectionNote: 'Falta un balón',
        decidedBy: OWNER,
        decidedAt: serverTimestamp(),
        ...stamp,
      });
    },
  ],
  [
    'list the pending orders on its approved shift (a driver)',
    'driver-a',
    async (db) => {
      await seedShiftOf(env, 'driver-a');
      await seedOrder(env, ORDER, storedOrder('pending'));
      const pending = where('status', '==', 'pending');
      return getDocs(query(collection(db, `distributors/${A}/orders`), pending, limit(20)));
    },
  ],
  [
    'accept a pending order (a driver)',
    'driver-a',
    async (db) => {
      await seedShiftOf(env, 'driver-a');
      await seedOrder(env, ORDER, storedOrder('pending'));
      return moveOrder(db, {
        id: ORDER,
        patch: {
          status: 'assigned',
          driverUid: 'driver-a',
          shiftId: shiftOf('driver-a'),
          assignedAt: serverTimestamp(),
        },
        entry: {
          from: 'pending',
          to: 'assigned',
          at: serverTimestamp(),
          byUid: 'driver-a',
          byRole: 'driver',
          driverUid: 'driver-a',
          previousDriverUid: null,
          reason: null,
          note: null,
        },
        shift: shiftOf('driver-a'),
      });
    },
  ],
  // PLAN 5.1 and 5.3–5.5 (user 2026-12-15).
  [
    'pause its shift (a driver)',
    'driver-a',
    async (db) => {
      await seedShiftOf(env, 'driver-a');
      return updateDoc(doc(db, shiftPath(A, shiftOf('driver-a'))), {
        status: 'paused',
        pausedBy: 'driver-a',
        pausedAt: serverTimestamp(),
        ...stamp,
      });
    },
  ],
  [
    'bring a shift back to be settled',
    OWNER,
    async (db) => {
      await seedShiftOf(env, 'driver-a');
      return updateDoc(doc(db, shiftPath(A, shiftOf('driver-a'))), {
        status: 'closing',
        endOdometerKm: 1300,
        endedBy: OWNER,
        endedAt: serverTimestamp(),
        ...stamp,
      });
    },
  ],
  [
    'read the settlement of a shift (the owner)',
    OWNER,
    async (db) => {
      await seedDoc(env, settlementPath(A, SHIFT), { driverUid: 'driver-a', settledAt: AT });
      return getDoc(doc(db, settlementPath(A, SHIFT)));
    },
  ],
  [
    'read the settlement of its shift (a driver)',
    'driver-a',
    async (db) => {
      await seedDoc(env, settlementPath(A, SHIFT), { driverUid: 'driver-a', settledAt: AT });
      return getDoc(doc(db, settlementPath(A, SHIFT)));
    },
  ],
  [
    'read whether a helper is out (a driver)',
    'driver-a',
    async (db) => {
      await seedDoc(env, helperPointerPath(A, 'h00'), { shiftId: SHIFT, updatedAt: AT });
      return getDoc(doc(db, helperPointerPath(A, 'h00')));
    },
  ],
  [
    "read a vehicle's last odometer (a driver)",
    'driver-a',
    async (db) => {
      await seedDoc(env, odometerPath(A, 'v00'), { km: 10, shiftId: SHIFT, updatedAt: AT });
      return getDoc(doc(db, odometerPath(A, 'v00')));
    },
  ],
];

/** PLAN 4.4 (user, 2026-12-05): an account the distributor no longer serves from the app. */
const BLOCK_PATH = `distributors/${A}/blockedCustomers/${CUSTOMER_UID}`;
const BLOCKED_FROM = orderId('blockedFrom');
const seedBlock = async () => {
  await seedOrder(env, BLOCKED_FROM, storedOrder('delivered'));
  await seedDoc(env, BLOCK_PATH, {
    orderId: BLOCKED_FROM,
    blockedBy: OWNER,
    blockedAt: AT,
    reason: null,
  });
};
const BLOCKS: Case[] = [
  [
    'block an account (the owner)',
    OWNER,
    async (db) => {
      await seedOrder(env, BLOCKED_FROM, storedOrder('delivered'));
      return setDoc(doc(db, BLOCK_PATH), {
        orderId: BLOCKED_FROM,
        blockedBy: OWNER,
        blockedAt: serverTimestamp(),
        reason: 'Pedidos falsos',
      });
    },
  ],
  [
    'read a block (the owner)',
    OWNER,
    async (db) => {
      await seedBlock();
      return getDoc(doc(db, BLOCK_PATH));
    },
  ],
  [
    'list the blocks (the owner)',
    OWNER,
    async (db) => {
      await seedBlock();
      return getDocs(
        query(
          collection(db, `distributors/${A}/blockedCustomers`),
          limit(BLOCKED_CUSTOMERS_QUERY_LIMIT),
        ),
      );
    },
  ],
  [
    'lift a block (the owner)',
    OWNER,
    async (db) => {
      await seedBlock();
      return deleteDoc(doc(db, BLOCK_PATH));
    },
  ],
];

/** PLAN 4.9 (user, 2026-12-21): the book of customers. */
const AT_THE_DOOR = orderId('door');
const CARDS: Case[] = [
  [
    'save a card of the book (the owner)',
    OWNER,
    (db) => setDoc(doc(db, customerPath(A)), officeCard(OWNER)),
  ],
  [
    'read a card of the book (the owner)',
    OWNER,
    async (db) => {
      await seedCard(env);
      return getDoc(doc(db, customerPath(A)));
    },
  ],
  [
    'list the book (the owner)',
    OWNER,
    (db) =>
      getDocs(query(collection(db, `distributors/${A}/customers`), limit(CUSTOMERS_QUERY_LIMIT))),
  ],
  [
    'delete a card of the book (the owner)',
    OWNER,
    async (db) => {
      await seedCard(env);
      return deleteDoc(doc(db, customerPath(A)));
    },
  ],
  [
    'read the card of the order it carries (a driver)',
    'driver-a',
    async (db) => {
      await seedCard(env);
      await seedCarried(env, { id: AT_THE_DOOR, status: 'onTheWay' });
      return getDoc(doc(db, customerPath(A)));
    },
  ],
  [
    'save the point at the door (a driver)',
    'driver-a',
    async (db) => {
      await seedCard(env);
      await seedCarried(env, { id: AT_THE_DOOR, status: 'arrived' });
      return updateDoc(doc(db, customerPath(A)), {
        point: { lat: -12.0561, lng: -77.0433 },
        pointBy: 'driver-a',
        pointAt: serverTimestamp(),
      });
    },
  ],
];

/** PLAN 4.6 (user, 2026-12-13): the rating of a delivery, apart from the order. */
const RATED = orderId('rated');
const seedRating = async () => {
  await seedOrder(env, RATED, storedOrder('delivered'));
  await seedDoc(env, ratingPath(A, RATED), newRating({ createdAt: AT }));
};
const RATINGS: Case[] = [
  [
    'rate the delivery of its order',
    CUSTOMER_UID,
    async (db) => {
      await seedOrder(env, ORDER, storedOrder('delivered'));
      return setDoc(doc(db, ratingPath(A, ORDER)), newRating());
    },
  ],
  [
    'read the rating it gave',
    CUSTOMER_UID,
    async (db) => {
      await seedRating();
      return getDoc(doc(db, ratingPath(A, RATED)));
    },
  ],
  [
    'ask whether it rated its order',
    CUSTOMER_UID,
    async (db) => {
      await seedOrder(env, ORDER, storedOrder('delivered'));
      return getDoc(doc(db, ratingPath(A, ORDER)));
    },
  ],
  [
    'read a rating (the dispatcher)',
    'dispatcher-a',
    async (db) => {
      await seedRating();
      return getDoc(doc(db, ratingPath(A, RATED)));
    },
  ],
  [
    'list the ratings (the owner)',
    OWNER,
    async (db) => {
      await seedRating();
      return getDocs(
        query(
          collection(db, `distributors/${A}/ratings`),
          where('driverUid', '!=', OWNER),
          limit(RATINGS_QUERY_LIMIT),
        ),
      );
    },
  ],
];

/** PLAN 8.1 (§11 2026-12-16): the summaries of a closed day of the reports. */
const SUMMARY_DAY = addDays(reportDayOf(new Date()), -30);
const signed = (by: string) => ({
  version: DAY_SUMMARY_VERSION,
  computedBy: by,
  computedAt: serverTimestamp(),
});
const SUMMARIES: Case[] = [
  [
    'store the operation of a day (the dispatcher)',
    'dispatcher-a',
    (db) =>
      setDoc(doc(db, `distributors/${A}/dailyOps/${SUMMARY_DAY}`), {
        ...summarizeOperation(SUMMARY_DAY, []),
        drivers: '',
        ...signed('dispatcher-a'),
      }),
  ],
  [
    'store the sales of a day (the owner)',
    OWNER,
    (db) =>
      setDoc(doc(db, `distributors/${A}/dailySales/${SUMMARY_DAY}`), {
        ...summarizeSales(SUMMARY_DAY, 'PEN', []),
        ...signed(OWNER),
      }),
  ],
  [
    'list the operation of a range (the dispatcher)',
    'dispatcher-a',
    (db) =>
      getDocs(query(collection(db, `distributors/${A}/dailyOps`), limit(MAX_REPORT_RANGE_DAYS))),
  ],
  [
    'list the sales of a range (the owner)',
    OWNER,
    (db) =>
      getDocs(query(collection(db, `distributors/${A}/dailySales`), limit(MAX_REPORT_RANGE_DAYS))),
  ],
];

const CASES = [
  ...OWN,
  ...DISTRIBUTOR,
  ...PLATFORM,
  ...ORDERS,
  ...SHIFTS,
  ...BLOCKS,
  ...CARDS,
  ...RATINGS,
  ...SUMMARIES,
];

/** Every way to hold a session on that account that is not Google with a verified e-mail. */
const OTHER_SESSIONS: [string, (uid: string) => Db][] = [
  ['a password session', (uid) => verifiedThrough(env, uid, 'password')],
  ['an anonymous session', (uid) => signedInAnonymously(env, uid)],
  [
    'an anonymous session that claims a verified e-mail',
    (uid) => verifiedThrough(env, uid, 'anonymous'),
  ],
  ['a custom-token session', (uid) => env.authenticatedContext(uid).firestore()],
  ['a Google session without a verified e-mail', (uid) => unverified(env, uid)],
];

describe('with a Google session and a verified e-mail', () => {
  it.each(CASES)('lets the account %s', async (_action, uid, act) => {
    await assertSucceeds(act(verified(env, uid)));
  });
});

describe.each(OTHER_SESSIONS)('with %s on the same account', (_session, sessionOf) => {
  it.each(CASES)('blocks it from trying to %s', async (_action, uid, act) => {
    await assertFails(act(sessionOf(uid)));
  });
});

describe('without a session', () => {
  it.each(CASES)('blocks a visitor from trying to %s', async (_action, _uid, act) => {
    await assertFails(act(anonymous(env)));
  });
});
