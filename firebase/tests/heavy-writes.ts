// The writes of the shift, the order and the invitation as the app sends them, each in its lightest
// and its heaviest shape: what expression-budget.rules.test.ts weighs against the limit of
// 1 000 expressions per document. Invented names and plates: the repo is public.
import type { RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, serverTimestamp, Timestamp, updateDoc } from 'firebase/firestore';
import type { OrderStatus } from '../../src/domain/orders/status';
import { STATUS_TIMESTAMP } from '../../src/domain/orders/status';
import {
  CUSTOMER_UID,
  daysFromNow,
  INVITE_CODE,
  joinWith,
  plantStockDoc,
  plantStockPath,
  productPath,
  promotionDoc,
  promotionPath,
  seedDoc,
  seedInvite,
  verified,
  WORLD,
} from './helpers';
import {
  INSIDE,
  line,
  logEntry,
  moveOrder,
  newContact,
  newOrder,
  OTHER_DRIVER,
  orderId,
  phoneOrder,
  placeOrder,
  seedOrder,
  shiftOf,
  storedOrder,
} from './order-helpers';
import { CLOSING_SHIFT, closing, lineOf, settle } from './settlement-helpers';
import {
  approveShift,
  newShift,
  odometerPath,
  openShift,
  seedShift,
  shiftId,
  shiftPath,
  storedShift,
} from './shift-helpers';

const A = WORLD.a.d;
const PAST = Timestamp.fromDate(new Date('2026-02-01T12:00:00Z'));
const HOUR_MS = 60 * 60 * 1000;
const SHIFT = shiftId('Weighed');
const SIX = ['p00', 'p01', 'p03', 'p04', 'p05', 'p06'];
const LONGEST = 'Ñ'.repeat(200);

export type Role = 'owner' | 'dispatcher' | 'driver' | 'customer';
const UID: Record<Role, string> = {
  owner: 'owner-a',
  dispatcher: 'dispatcher-a',
  driver: 'driver-a',
  customer: CUSTOMER_UID,
};

export interface HeavyWrite {
  name: string;
  /** Writes what the request needs with the rules off, then sends the request. */
  send: (env: RulesTestEnvironment) => Promise<void>;
}

const loadOf = (products: string[], units: number) =>
  Object.fromEntries(products.map((productId) => [productId, units]));

/** What the shift has sold and named when it already delivered orders, or nothing at all. */
const WORKED = {
  soldLoad: { p00: 2, p01: 1 },
  currentOrderId: orderId('before'),
  lastDeliveredOrderId: orderId('before'),
};

/** A shift of `driver-a`; `worked`, it already delivered an order of its own. */
async function seedWeighedShift(
  env: RulesTestEnvironment,
  worked: boolean,
  change: Record<string, unknown> = {},
) {
  if (worked) {
    const delivered = storedOrder('delivered', { shiftId: SHIFT });
    await seedOrder(env, orderId('before'), delivered);
  }
  await seedShift(env, SHIFT, storedShift('driver-a', { ...(worked ? WORKED : {}), ...change }));
}

const PAUSED = { status: 'paused', pausedBy: 'driver-a', pausedAt: PAST };
/** What a shift paused and resumed once before keeps: the signature of both. */
const PAUSED_AGAIN = { ...PAUSED, resumedBy: 'owner-a', resumedAt: PAST };

const changeShift = (env: RulesTestEnvironment, role: Role, patch: Record<string, unknown>) =>
  updateDoc(doc(verified(env, UID[role]), shiftPath(A, SHIFT)), {
    updatedAt: serverTimestamp(),
    ...patch,
  });

const workedName = (worked: boolean) => (worked ? 'with deliveries' : 'just out');

function openings(): HeavyWrite[] {
  return [1, 6].map((products) => ({
    name: `open a shift with ${products} products and a helper`,
    send: async (env) => {
      // Both pointers name an earlier shift, closed: replacing them costs more than creating them.
      await seedShift(env, shiftId('Earlier'), storedShift('driver-a', { status: 'closed' }));
      await seedDoc(env, odometerPath(A, 'v01'), {
        km: 1100,
        shiftId: shiftId('Earlier'),
        updatedAt: PAST,
      });
      const declaredLoad = loadOf(SIX.slice(0, products), 3);
      await openShift(verified(env, 'driver-a'), { shift: newShift('driver-a', { declaredLoad }) });
    },
  }));
}

function decisions(): HeavyWrite[] {
  const roles = ['owner', 'dispatcher'] as const;
  return roles.flatMap((role) => [
    ...[1, 6].map((products) => ({
      name: `approve ${products} products, by the ${role}`,
      send: async (env: RulesTestEnvironment) => {
        const load = loadOf(SIX.slice(0, products), 3);
        const requested = { status: 'requested', approvedLoad: null, decidedBy: null };
        await seedWeighedShift(env, false, { ...requested, decidedAt: null, declaredLoad: load });
        for (const productId of SIX) {
          const empty = productId === 'p00' ? 12 : 0;
          await seedDoc(env, plantStockPath(A, productId), plantStockDoc({ full: 40, empty }));
        }
        await approveShift(verified(env, UID[role]), {
          id: SHIFT,
          load,
          before: loadOf(SIX, 40),
          authorUid: UID[role],
        });
      },
    })),
    {
      name: `reject with the longest reason, by the ${role}`,
      send: async (env: RulesTestEnvironment) => {
        const requested = { status: 'requested', approvedLoad: null, decidedBy: null };
        await seedWeighedShift(env, false, { ...requested, decidedAt: null });
        await changeShift(env, role, {
          status: 'rejected',
          rejectionNote: LONGEST,
          decidedBy: UID[role],
          decidedAt: serverTimestamp(),
        });
      },
    },
  ]);
}

function assignments(): HeavyWrite[] {
  const roles = ['owner', 'dispatcher', 'driver'] as const;
  return roles.flatMap((role) =>
    [false, true].map((worked) => ({
      name: `give a pending order to the shift, by the ${role}, ${workedName(worked)}`,
      send: async (env: RulesTestEnvironment) => {
        await seedWeighedShift(env, worked);
        const id = orderId('taken');
        await seedOrder(env, id, storedOrder('pending'));
        await moveOrder(verified(env, UID[role]), {
          id,
          patch: {
            status: 'assigned',
            driverUid: 'driver-a',
            shiftId: SHIFT,
            assignedAt: serverTimestamp(),
          },
          entry: logEntry({
            from: 'pending',
            to: 'assigned',
            byUid: UID[role],
            byRole: role,
            driverUid: 'driver-a',
          }),
          shift: SHIFT,
        });
      },
    })),
  );
}

function deliveries(): HeavyWrite[] {
  const baskets = [
    { basket: '1 line', products: ['p00'] },
    { basket: '6 lines', products: SIX },
    { basket: '3 pairs of lines', products: ['p00', 'p00', 'p01', 'p01', 'p03', 'p03'] },
    { basket: '2 pairs and 2 lines', products: ['p00', 'p01', 'p03', 'p04', 'p00', 'p01'] },
  ];
  const cases = baskets.flatMap((basket) =>
    (['approved', 'paused'] as const).flatMap((status) =>
      [false, true].map((worked) => ({ ...basket, status, worked })),
    ),
  );
  return cases.map(({ basket, products, status, worked }) => ({
    name: `deliver ${basket}, shift ${status}, ${workedName(worked)}`,
    send: async (env) => {
      const id = orderId('arrived');
      await seedWeighedShift(env, worked, {
        approvedLoad: loadOf(SIX, 4),
        ...(status === 'paused' ? PAUSED_AGAIN : {}),
        currentOrderId: id,
      });
      const order = storedOrder('arrived', {
        shiftId: SHIFT,
        lines: products.map((productId) => line({ productId, quantity: 1 })),
      });
      await seedOrder(env, id, order);
      const sold: Record<string, number> = worked ? { ...WORKED.soldLoad } : {};
      for (const productId of products) sold[productId] = (sold[productId] ?? 0) + 1;
      await moveOrder(verified(env, 'driver-a'), {
        id,
        patch: {
          status: 'delivered',
          deliveredAt: serverTimestamp(),
          payment: { method: 'yape', amountCents: order.totalCents },
        },
        entry: logEntry({
          from: 'arrived',
          to: 'delivered',
          byUid: 'driver-a',
          byRole: 'driver',
          driverUid: 'driver-a',
        }),
        count: { shiftId: SHIFT, soldLoad: sold },
      });
    },
  }));
}

function pausesAndReturns(): HeavyWrite[] {
  const roles = ['owner', 'dispatcher', 'driver'] as const;
  return roles.flatMap((role) =>
    [false, true].flatMap((worked) => [
      {
        name: `pause, by the ${role}, ${workedName(worked)}`,
        send: async (env: RulesTestEnvironment) => {
          await seedWeighedShift(env, worked);
          const signature = { pausedBy: UID[role], pausedAt: serverTimestamp() };
          await changeShift(env, role, { status: 'paused', ...signature });
        },
      },
      {
        name: `resume, by the ${role}, ${workedName(worked)}`,
        send: async (env: RulesTestEnvironment) => {
          await seedWeighedShift(env, worked, worked ? PAUSED_AGAIN : PAUSED);
          const signature = { resumedBy: UID[role], resumedAt: serverTimestamp() };
          await changeShift(env, role, { status: 'approved', ...signature });
        },
      },
      ...(['approved', 'paused'] as const).map((status) => ({
        name: `bring back from ${status}, by the ${role}, ${workedName(worked)}`,
        send: async (env: RulesTestEnvironment) => {
          await seedWeighedShift(env, worked, status === 'paused' ? PAUSED_AGAIN : {});
          await changeShift(env, role, {
            status: 'closing',
            endOdometerKm: 1250,
            endedBy: UID[role],
            endedAt: serverTimestamp(),
          });
        },
      })),
    ]),
  );
}

function settlements(): HeavyWrite[] {
  return [1, 6].flatMap((products) =>
    [false, true].map((corrected) => ({
      name: `settle ${products} products, ${corrected ? 'all corrected with a note' : 'balanced'}`,
      send: async (env: RulesTestEnvironment) => {
        const slots = SIX.slice(0, products);
        const shift = { approvedLoad: loadOf(slots, 3), soldLoad: { p00: 1 } };
        await seedShift(env, CLOSING_SHIFT, closing(shift));
        await seedDoc(env, odometerPath(A, 'v01'), {
          km: 1100,
          shiftId: shiftId('Last'),
          updatedAt: PAST,
        });
        const back = corrected ? 1 : 2;
        const lines = Object.fromEntries(
          slots.map((p) => [p, p === 'p00' ? lineOf(back, 2, 1, 1) : lineOf(3, 3)]),
        );
        const km = { startOdometerKm: 1150, endOdometerKm: 1240 };
        await settle(
          verified(env, 'owner-a'),
          corrected
            ? { lines, shift: km, settlement: { ...km, note: LONGEST }, odometer: { km: 1240 } }
            : { lines },
        );
      },
    })),
  );
}

export const SHIFT_WRITES: HeavyWrite[] = [
  ...openings(),
  ...decisions(),
  ...assignments(),
  ...deliveries(),
  ...pausesAndReturns(),
];

export const SETTLEMENT_WRITES: HeavyWrite[] = settlements();

// ---------------------------------------------------------------------------------- orders ----

const REFILLS = ['p00', 'p03', 'p04', 'p05', 'p06', 'p07'];

const priced = (productId: string, unitPriceCents: number, promotionId: string | null) =>
  line({
    productId,
    quantity: 1,
    unitPriceCents,
    discountCents: 5200 - unitPriceCents,
    promotionId,
    promotionTitle: promotionId === null ? null : 'Precio especial',
  });

type Lines = Record<string, unknown>[];
type Promotions = Record<string, Record<string, unknown>>;

const seedRunningPromotion = async (
  env: RulesTestEnvironment,
  slot: string,
  change: Record<string, unknown>,
) => {
  // As creating a promotion leaves its products: the price locked while it runs.
  await env.withSecurityRulesDisabled(async (context) => {
    for (const productId of REFILLS) {
      const product = doc(context.firestore(), productPath(A, productId));
      await updateDoc(product, { promotedUntil: daysFromNow(30) });
    }
  });
  const at = Timestamp.fromMillis(Date.now() - HOUR_MS);
  const stamps = { startsAt: at, createdAt: at, updatedAt: at };
  const data = promotionDoc({
    priceSource: undefined,
    priceCents: undefined,
    maxUnitsPerOrder: 6,
    ...stamps,
    ...change,
  });
  await seedDoc(env, promotionPath(A, slot), data);
};

/** One percentage on six products: every line at the price of the same promotion. */
const PERCENTAGE = {
  seed: (env: RulesTestEnvironment, soldUnits: number) =>
    seedRunningPromotion(env, 'o00', {
      type: 'percentOff',
      percent: 10,
      productIds: REFILLS,
      soldUnits,
    }),
  lines: REFILLS.map((productId) => priced(productId, 4680, 'o00')),
  promotions: (units: number): Promotions => ({ o00: { soldUnits: units * 6 } }),
};

/** Three pairs "lleva 2, paga 1", each of a promotion of its own. */
const PAIR_SLOTS = ['o00', 'o01', 'o02'];
const PAIRS = {
  seed: async (env: RulesTestEnvironment, soldUnits: number) => {
    for (const [index, slot] of PAIR_SLOTS.entries()) {
      await seedRunningPromotion(env, slot, {
        type: 'buyXPayY',
        buyUnits: 2,
        payUnits: 1,
        productIds: [REFILLS[index]],
        totalUnits: 20,
        soldUnits,
      });
    }
  },
  lines: PAIR_SLOTS.flatMap((slot, index) => [
    priced(String(REFILLS[index]), 5200, slot),
    priced(String(REFILLS[index]), 0, slot),
  ]),
  promotions: (units: number): Promotions =>
    Object.fromEntries(PAIR_SLOTS.map((slot) => [slot, { soldUnits: units * 2 }])),
};

const AT_LIST_PRICE = {
  seed: () => Promise.resolve(),
  promotions: (): Promotions => ({}),
};

const BASKETS = [
  { basket: '1 line', ...AT_LIST_PRICE, lines: [priced('p00', 5200, null)] as Lines },
  {
    basket: '6 lines',
    ...AT_LIST_PRICE,
    lines: REFILLS.map((p) => priced(p, 5200, null)) as Lines,
  },
  { basket: '6 lines of one percentage', ...PERCENTAGE },
  { basket: '6 lines of 3 promotions', ...PAIRS },
];

const longestContact = (customerUid: string | null) =>
  newContact(customerUid, {
    customerName: 'Ñ'.repeat(80),
    address: { point: INSIDE, line: 'Á'.repeat(160), reference: 'É'.repeat(160) },
  });

const allowSixCylinders = (env: RulesTestEnvironment) =>
  env.withSecurityRulesDisabled((context) =>
    updateDoc(doc(context.firestore(), `distributors/${A}`), { maxCylindersPerOrder: 6 }),
  );

function newOrders(): HeavyWrite[] {
  return BASKETS.flatMap(({ basket, seed, lines, promotions }) => [
    {
      name: `order ${basket} from the app`,
      send: async (env: RulesTestEnvironment) => {
        await allowSixCylinders(env);
        await seed(env, 0);
        await placeOrder(verified(env, CUSTOMER_UID), {
          order: newOrder(CUSTOMER_UID, { lines }),
          contact: longestContact(CUSTOMER_UID),
          promotions: promotions(1),
        });
      },
    },
    {
      name: `order ${basket} by phone, by the dispatcher`,
      send: async (env: RulesTestEnvironment) => {
        await seed(env, 0);
        await placeOrder(verified(env, 'dispatcher-a'), {
          order: phoneOrder('dispatcher-a', { lines }),
          contact: longestContact(null),
          byRole: 'dispatcher',
          promotions: promotions(1),
        });
      },
    },
  ]);
}

interface Step {
  from: OrderStatus;
  to: OrderStatus;
  role: Role;
  /** The driver that gets the order, when the step gives it to one. */
  driver?: string;
}

const STEPS: Step[] = [
  { from: 'pending', to: 'assigned', role: 'driver', driver: 'driver-a' },
  { from: 'assigned', to: 'onTheWay', role: 'driver' },
  { from: 'onTheWay', to: 'arrived', role: 'driver' },
  { from: 'pending', to: 'assigned', role: 'dispatcher', driver: 'driver-a' },
  { from: 'assigned', to: 'assigned', role: 'dispatcher', driver: OTHER_DRIVER },
  { from: 'assigned', to: 'pending', role: 'dispatcher' },
  { from: 'assigned', to: 'assigned', role: 'owner', driver: OTHER_DRIVER },
  { from: 'assigned', to: 'pending', role: 'owner' },
];

function orderSteps(): HeavyWrite[] {
  return STEPS.map(({ from, to, role, driver }) => ({
    name: `order ${from} → ${to}, by the ${role}`,
    send: async (env) => {
      const id = orderId('moved');
      await seedOrder(env, id, storedOrder(from));
      const before = from === 'pending' ? null : 'driver-a';
      const leavesDriver = from === 'assigned' && to !== 'onTheWay';
      const after = driver ?? (to === 'pending' ? null : before);
      await moveOrder(verified(env, UID[role]), {
        id,
        patch: {
          status: to,
          ...(to === 'pending'
            ? { driverUid: null, shiftId: null, assignedAt: null }
            : { [STATUS_TIMESTAMP[to]]: serverTimestamp() }),
          ...(driver ? { driverUid: driver, shiftId: shiftOf(driver) } : {}),
        },
        entry: logEntry({
          from,
          to,
          byUid: UID[role],
          byRole: role,
          driverUid: after,
          previousDriverUid: leavesDriver ? before : null,
          note: leavesDriver ? LONGEST : null,
        }),
        ...(driver ? { shift: shiftOf(driver) } : {}),
      });
    },
  }));
}

function cancellations(): HeavyWrite[] {
  const cases = [
    { role: 'customer', from: 'pending' },
    { role: 'dispatcher', from: 'pending' },
    { role: 'dispatcher', from: 'arrived' },
    { role: 'owner', from: 'arrived' },
  ] as const;
  return cases.flatMap(({ role, from }) =>
    BASKETS.map(({ basket, seed, lines, promotions }) => ({
      name: `cancel ${basket} from ${from}, by the ${role}`,
      send: async (env: RulesTestEnvironment) => {
        const id = orderId('cancelled');
        const units = basket.includes('3 promotions') ? 2 : 6;
        await seed(env, units);
        const createdAt = Timestamp.fromMillis(Date.now() - HOUR_MS / 2);
        await seedOrder(env, id, storedOrder(from, { lines, createdAt }));
        const reason = role === 'customer' ? 'customerRequest' : 'other';
        await moveOrder(verified(env, UID[role]), {
          id,
          patch: { status: 'cancelled', cancelledAt: serverTimestamp(), cancellation: { reason } },
          entry: logEntry({
            from,
            to: 'cancelled',
            byUid: UID[role],
            byRole: role,
            driverUid: from === 'pending' ? null : 'driver-a',
            reason,
            note: role === 'customer' ? null : LONGEST,
          }),
          promotions: promotions(0),
        });
      },
    })),
  );
}

export const ORDER_WRITES: HeavyWrite[] = [...newOrders(), ...orderSteps(), ...cancellations()];

// ----------------------------------------------------------------------------- invitations ----

export const INVITATION_WRITES: HeavyWrite[] = (['driver', 'dispatcher', 'owner'] as const).map(
  (role) => ({
    name: `use an invitation as ${role}`,
    send: async (env) => {
      await seedInvite(env, A, INVITE_CODE, { role, email: `${CUSTOMER_UID}@example.com` });
      await joinWith(verified(env, CUSTOMER_UID), {
        d: A,
        code: INVITE_CODE,
        uid: CUSTOMER_UID,
        role,
      });
    },
  }),
);
