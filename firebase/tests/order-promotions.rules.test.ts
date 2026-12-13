// PLAN 4.2 (user 2026-12-13) — promotions applied to the order: the promotional price frozen in
// its lines, checked by the rule of the promotion written in the same request (takenByOrder),
// bound by the order's contact (promotionsTaken). glp-domain §6, invariants 11, 12 and 15.
import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, serverTimestamp, Timestamp, updateDoc } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MAX_ORDER_LINES } from '../../src/domain/orders/constants';
import type { OrderStatus } from '../../src/domain/orders/status';
import {
  createEnv,
  CUSTOMER_UID,
  daysFromNow,
  type Db,
  productPath,
  promotionDoc,
  promotionPath,
  seedDoc,
  seedProfile,
  seedWorld,
  verified,
  verifiedThrough,
  WORLD,
} from './helpers';
import {
  INSIDE,
  line,
  logEntry,
  moveOrder,
  newContact,
  newOrder,
  orderId,
  phoneOrder,
  placeOrder,
  seedCatalog,
  seedOrder,
  storedOrder,
} from './order-helpers';

let env: RulesTestEnvironment;
const A = WORLD.a.d;
const B = WORLD.b.d;
const HOUR_MS = 3_600_000;
const hoursFromNow = (hours: number) => Timestamp.fromMillis(Date.now() + hours * HOUR_MS);

const customer = () => verified(env, CUSTOMER_UID);
const as = (uid: string) => verified(env, uid);

/** The title of every promotion of the tests (`promotionDoc`), frozen in the lines it prices. */
const TITLE = 'Precio especial';

/** A line of p00 (or `productId`) priced at `unit` under `promotionId`, with its title. */
function priced(
  quantity: number,
  unit: number,
  promotionId: string | null = 'o00',
  change: Record<string, unknown> = {},
): Record<string, unknown> {
  const list = Number(change.listPriceCents ?? 5200);
  return line({
    quantity,
    listPriceCents: list,
    unitPriceCents: unit,
    discountCents: (list - unit) * quantity,
    promotionId,
    promotionTitle: promotionId === null ? null : TITLE,
    ...change,
  });
}

/** A promotion of `d` live since an hour ago, written with the rules off. */
function seedPromotion(slot: string, change: Record<string, unknown> = {}, d = A) {
  const anHourAgo = hoursFromNow(-1);
  return seedDoc(
    env,
    promotionPath(d, slot),
    promotionDoc({ startsAt: anHourAgo, createdAt: anHourAgo, updatedAt: anHourAgo, ...change }),
  );
}

/** Switched off a while ago: nobody can take it any more. */
const SWITCHED_OFF = {
  active: false,
  switchedOffBy: 'owner-a',
  switchedOffAt: hoursFromNow(-0.2),
};

const totalOf = (lines: Record<string, unknown>[]) =>
  lines.reduce((sum, l) => sum + Number(l.unitPriceCents) * Number(l.quantity), 0);

/**
 * An order of the customer in `status` whose `lines` took promotions half an hour ago (after the
 * promotions of `seedPromotion` were created), written with the rules off.
 */
function seedTakenOrder(
  label: string,
  status: OrderStatus,
  lines: Record<string, unknown>[],
  d = A,
) {
  const change = { lines, totalCents: totalOf(lines), createdAt: hoursFromNow(-0.5) };
  return seedOrder(env, orderId(label), storedOrder(status, change), d);
}

interface Cancelling {
  d?: string;
  /** Promotions the batch gives units back to: slot → the fields its update writes. */
  promotions?: Record<string, Record<string, unknown>>;
  promotionsIn?: string;
  /** More fields of the order the batch writes. */
  patch?: Record<string, unknown>;
}

/** `uid` cancels the order `label` from `from` with its log entry, as the repository does. */
function cancel(uid: string, byRole: string, label: string, from: OrderStatus, c: Cancelling = {}) {
  const reason = byRole === 'customer' ? 'customerRequest' : 'duplicate';
  return moveOrder(as(uid), {
    ...(c.d ? { d: c.d } : {}),
    id: orderId(label),
    patch: {
      status: 'cancelled',
      cancelledAt: serverTimestamp(),
      cancellation: { reason },
      ...c.patch,
    },
    entry: logEntry({
      from,
      to: 'cancelled',
      byUid: uid,
      byRole,
      driverUid: from === 'pending' ? null : 'driver-a',
      reason,
    }),
    ...(c.promotions ? { promotions: c.promotions } : {}),
    ...(c.promotionsIn ? { promotionsIn: c.promotionsIn } : {}),
  });
}

async function setMaxCylinders(max: number, d = A) {
  await env.withSecurityRulesDisabled((context) =>
    updateDoc(doc(context.firestore(), `distributors/${d}`), { maxCylindersPerOrder: max }),
  );
}

/** Locks the price of every product on sale of `d` for 30 days, as creating a promotion does. */
async function lockPrices(d = A, change: Record<string, unknown> = {}) {
  await env.withSecurityRulesDisabled(async (context) => {
    for (const slot of ['p00', 'p01', 'p03', 'p04', 'p05', 'p06', 'p07', 'p08']) {
      await updateDoc(doc(context.firestore(), productPath(d, slot)), {
        promotedUntil: daysFromNow(30),
        ...change,
      });
    }
  });
}

interface AppPromoOrder {
  lines: Record<string, unknown>[];
  promotions?: Record<string, Record<string, unknown>>;
  db?: Db;
  d?: string;
  id?: string;
}

const orderApp = ({ lines, promotions, db, d, id }: AppPromoOrder) =>
  placeOrder(db ?? customer(), {
    d,
    id,
    order: newOrder(CUSTOMER_UID, { lines }),
    promotions,
  });

const orderByPhone = (uid: string, byRole: string, input: AppPromoOrder) =>
  placeOrder(as(uid), {
    d: input.d,
    id: input.id ?? orderId(`call${byRole}`),
    order: phoneOrder(uid, { lines: input.lines }),
    byRole,
    promotions: input.promotions,
  });

beforeAll(async () => {
  env = await createEnv('order-promotions');
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await seedWorld(env);
  await seedCatalog(env, A);
  await seedCatalog(env, B);
  await lockPrices(A);
  await lockPrices(B);
});

// --------------------------------------------------------------------------------------------
describe('an order takes a live promotion of its distributor', () => {
  it('P1 precio especial: the customer pays S/ 48.00 for each refill and soldUnits grows', async () => {
    await seedPromotion('o00');
    await assertSucceeds(
      orderApp({ lines: [priced(2, 4800)], promotions: { o00: { soldUnits: 2 } } }),
    );
  });

  it.each([
    ['owner-a', 'owner'],
    ['dispatcher-a', 'dispatcher'],
  ])('applies on its own in a phone order of %s (D14)', async (uid, byRole) => {
    await seedPromotion('o00');
    await assertSucceeds(
      orderByPhone(uid, byRole, {
        lines: [priced(2, 4800)],
        promotions: { o00: { soldUnits: 2 } },
      }),
    );
  });

  it('P2 porcentaje: rounds the discount of each unit up to the cent', async () => {
    await env.withSecurityRulesDisabled((context) =>
      updateDoc(doc(context.firestore(), productPath(A, 'p04')), { refillPriceCents: 5250 }),
    );
    await seedPromotion('o01', {
      type: 'percentOff',
      priceSource: undefined,
      priceCents: undefined,
      percent: 15,
      productIds: ['p04'],
    });
    const at = (unit: number) => priced(1, unit, 'o01', { productId: 'p04', listPriceCents: 5250 });
    // 15 % of S/ 52.50 is S/ 7.875: S/ 7.88 off, S/ 44.62 to pay.
    await assertFails(
      orderApp({ lines: [at(4463)], promotions: { o01: { soldUnits: 1 } }, id: orderId('pct1') }),
    );
    await assertSucceeds(orderApp({ lines: [at(4462)], promotions: { o01: { soldUnits: 1 } } }));
  });

  it('S/ menos: the list price minus the amount, on any product it names', async () => {
    await seedPromotion('o02', {
      type: 'amountOff',
      priceSource: undefined,
      priceCents: undefined,
      amountCents: 1000,
      productIds: ['p00', 'p03'],
    });
    await assertSucceeds(
      orderApp({
        lines: [priced(1, 4200, 'o02'), priced(1, 4200, 'o02', { productId: 'p03' })],
        promotions: { o02: { soldUnits: 2 } },
      }),
    );
  });

  it('P3 al precio del gas: the full cylinder at the refill price of today', async () => {
    await seedPromotion('o03', {
      priceSource: 'refill',
      priceCents: null,
      saleMode: 'full',
      maxUnitsPerOrder: 1,
      totalUnits: 10,
    });
    const full = priced(1, 5200, 'o03', { saleMode: 'full', listPriceCents: 18500 });
    await assertSucceeds(orderApp({ lines: [full], promotions: { o03: { soldUnits: 1 } } }));
  });

  it.each([
    [2, 1, [priced(1, 5200), priced(1, 0)]],
    [3, 2, [priced(2, 5200), priced(1, 0)]],
  ])('lleva %i, paga %i: the free unit in its own line at 0', async (buy, pay, lines) => {
    await seedPromotion('o00', {
      type: 'buyXPayY',
      priceSource: undefined,
      priceCents: undefined,
      buyUnits: buy,
      payUnits: pay,
      maxUnitsPerOrder: buy,
      totalUnits: 20,
    });
    await assertSucceeds(orderApp({ lines, promotions: { o00: { soldUnits: buy } } }));
  });

  it('the units over the cap per order go in a line of their own at list price', async () => {
    await seedPromotion('o00');
    await assertSucceeds(
      orderApp({
        lines: [priced(2, 4800), priced(1, 5200, null)],
        promotions: { o00: { soldUnits: 2 } },
      }),
    );
  });

  it('takes the last units of the total cap', async () => {
    await seedPromotion('o00', { totalUnits: 10, soldUnits: 8 });
    await assertSucceeds(
      orderApp({ lines: [priced(2, 4800)], promotions: { o00: { soldUnits: 10 } } }),
    );
  });
});

// --------------------------------------------------------------------------------------------
describe('a promotion that must not apply (invariant 11)', () => {
  const take = () => orderApp({ lines: [priced(2, 4800)], promotions: { o00: { soldUnits: 2 } } });

  it.each([
    ['ended', { endsAt: hoursFromNow(-0.5) }],
    ['not started yet', { startsAt: hoursFromNow(1) }],
    ['saved without publishing', { active: false }],
    [
      'switched off',
      { active: false, switchedOffBy: 'owner-a', switchedOffAt: hoursFromNow(-0.5) },
    ],
    ['for another product', { productIds: ['p03'] }],
    ['for the full cylinder', { saleMode: 'full' }],
    ['with a cap per order below the units', { maxUnitsPerOrder: 1 }],
  ])('refuses a promotion %s', async (_case, change) => {
    await seedPromotion('o00', change);
    await assertFails(take());
  });

  it('refuses more units than the total cap leaves, even counted right', async () => {
    await seedPromotion('o00', { totalUnits: 5, soldUnits: 4 });
    await assertFails(
      orderApp({ lines: [priced(2, 4800)], promotions: { o00: { soldUnits: 6 } } }),
    );
  });

  // The list price may go down during a promotion (only up is locked): its price never goes
  // above the list, nor to 0.
  it('refuses a special price above a list price lowered meanwhile', async () => {
    await seedPromotion('o00');
    await lockPrices(A, { refillPriceCents: 4500 });
    await assertFails(
      orderApp({
        lines: [priced(1, 4800, 'o00', { listPriceCents: 4500 })],
        promotions: { o00: { soldUnits: 1 } },
      }),
    );
  });

  it('refuses an amount off that leaves a lowered list price at 0', async () => {
    await seedPromotion('o02', {
      type: 'amountOff',
      priceSource: undefined,
      priceCents: undefined,
      amountCents: 1000,
    });
    await lockPrices(A, { refillPriceCents: 1000 });
    await assertFails(
      orderApp({
        lines: [priced(1, 0, 'o02', { listPriceCents: 1000 })],
        promotions: { o02: { soldUnits: 1 } },
      }),
    );
  });

  it('refuses an order that names a promotion none of its lines takes', async () => {
    await seedPromotion('o00', { soldUnits: 3 });
    await assertFails(
      orderApp({ lines: [priced(1, 5200, null)], promotions: { o00: { soldUnits: 3 } } }),
    );
  });

  it('refuses a product whose price lock does not reach the end of the promotion', async () => {
    await lockPrices(A, { promotedUntil: daysFromNow(3) });
    await seedPromotion('o00');
    await assertFails(take());
  });

  it('refuses a product that never had a price lock', async () => {
    await seedCatalog(env, A);
    await seedPromotion('o00');
    await assertFails(take());
  });

  it("refuses B's promotion in an order of A", async () => {
    await seedPromotion('o05', {}, B);
    await assertFails(
      orderApp({ lines: [priced(2, 4800, 'o05')], promotions: { o05: { soldUnits: 2 } } }),
    );
  });

  it("refuses an order of A that writes B's promotion instead of its own", async () => {
    await seedPromotion('o00', {}, B);
    await seedPromotion('o00');
    await assertFails(
      placeOrder(customer(), {
        order: newOrder(CUSTOMER_UID, { lines: [priced(2, 4800)] }),
        promotions: { o00: { soldUnits: 2 } },
        promotionsIn: B,
      }),
    );
  });

  it('refuses a promotion of a read-only distributor, also by phone', async () => {
    const d = WORLD.suspended.d;
    await seedCatalog(env, d);
    await lockPrices(d);
    await seedPromotion('o00', {}, d);
    await assertFails(
      orderByPhone('owner-suspended', 'owner', {
        d,
        lines: [priced(2, 4800)],
        promotions: { o00: { soldUnits: 2 } },
      }),
    );
  });
});

// --------------------------------------------------------------------------------------------
describe('a tampered order (invariant 12)', () => {
  beforeEach(async () => {
    await seedPromotion('o00');
  });

  it.each([
    ['a deeper discount', [priced(2, 4700)]],
    ['a smaller discount', [priced(2, 4900)]],
    ['a discount that does not follow from the prices', [{ ...priced(2, 4800), discountCents: 0 }]],
    ['a list price that is not the catalogue', [priced(2, 4800, 'o00', { listPriceCents: 6000 })]],
    ['a free unit of a promotion that is not "lleva X, paga Y"', [priced(1, 0)]],
    ['a price above the list price', [priced(1, 5300)]],
    ['a slot that is not one', [priced(2, 4800, 'promo')]],
  ])('refuses %s', async (_case, lines) => {
    await assertFails(orderApp({ lines, promotions: { o00: { soldUnits: 2 } } }));
  });

  it('refuses a discount without naming a promotion', async () => {
    await assertFails(orderApp({ lines: [priced(2, 4800, null)] }));
  });

  it('refuses a line with a promotion the request does not write', async () => {
    await assertFails(orderApp({ lines: [priced(2, 4800)] }));
  });

  it.each([
    ['too few', 1],
    ['too many', 3],
    ['none', 0],
  ])('refuses soldUnits that grow by %s', async (_case, soldUnits) => {
    await assertFails(orderApp({ lines: [priced(2, 4800)], promotions: { o00: { soldUnits } } }));
  });

  it('refuses a promotion write that names another order', async () => {
    await seedOrder(env, orderId('old'), storedOrder('delivered'));
    await assertFails(
      orderApp({
        lines: [priced(2, 4800)],
        promotions: { o00: { soldUnits: 2, lastOrderId: orderId('old') } },
      }),
    );
  });

  it('refuses a promotion write that changes anything else', async () => {
    await assertFails(
      orderApp({
        lines: [priced(2, 4800)],
        promotions: { o00: { soldUnits: 2, title: 'Otra cosa' } },
      }),
    );
  });

  it('refuses a session that is not of Google, like every order', async () => {
    await assertFails(
      placeOrder(verifiedThrough(env, CUSTOMER_UID, 'password'), {
        order: newOrder(CUSTOMER_UID, { lines: [priced(2, 4800)] }),
        promotions: { o00: { soldUnits: 2 } },
      }),
    );
  });
});

// --------------------------------------------------------------------------------------------
describe('"lleva X, paga Y" lines', () => {
  beforeEach(async () => {
    await setMaxCylinders(MAX_ORDER_LINES);
    await seedPromotion('o00', {
      type: 'buyXPayY',
      priceSource: undefined,
      priceCents: undefined,
      buyUnits: 2,
      payUnits: 1,
      productIds: ['p00', 'p03'],
      maxUnitsPerOrder: 4,
      totalUnits: 20,
    });
  });

  const p03 = (quantity: number, unit: number) =>
    priced(quantity, unit, 'o00', { productId: 'p03' });

  it('takes a pair on each of two products', async () => {
    await assertSucceeds(
      orderApp({
        lines: [priced(1, 5200), priced(1, 0), p03(1, 5200), p03(1, 0)],
        promotions: { o00: { soldUnits: 4 } },
      }),
    );
  });

  it('refuses a pair of a product whose price lock does not reach the end', async () => {
    await lockPrices(A, { promotedUntil: hoursFromNow(1) });
    await assertFails(
      orderApp({ lines: [priced(1, 5200), priced(1, 0)], promotions: { o00: { soldUnits: 2 } } }),
    );
  });

  // The totals add up (3 paid, 3 free), but p03 gets 2 free for 1 paid.
  it('refuses one product paying for the free units of another', async () => {
    await seedPromotion('o00', {
      type: 'buyXPayY',
      priceSource: undefined,
      priceCents: undefined,
      buyUnits: 2,
      payUnits: 1,
      productIds: ['p00', 'p03'],
      maxUnitsPerOrder: 6,
      totalUnits: 20,
    });
    await assertFails(
      orderApp({
        lines: [priced(2, 5200), priced(1, 0), p03(1, 5200), p03(2, 0)],
        promotions: { o00: { soldUnits: 6 } },
      }),
    );
  });

  it.each([
    ['a free unit with nothing paid before it', [priced(1, 0), priced(1, 5200)]],
    ['a free unit of another product than the paid one', [priced(1, 5200), p03(1, 0)]],
    ['two free units for one paid', [priced(1, 5200), priced(1, 0), priced(1, 0)]],
    ['more free units than the group gives', [priced(1, 5200), priced(2, 0)]],
    ['a paid unit without its free one', [priced(1, 5200), priced(1, 5200, null)]],
    ['a paid unit at a lower price', [priced(1, 5000), priced(1, 0)]],
  ])('refuses %s', async (_case, lines) => {
    const soldUnits = lines.reduce(
      (sum, l) => sum + (l.promotionId === 'o00' ? Number(l.quantity) : 0),
      0,
    );
    await assertFails(orderApp({ lines, promotions: { o00: { soldUnits } } }));
  });
});

// --------------------------------------------------------------------------------------------
describe('soldUnits of a promotion', () => {
  it('nobody raises it without an order made in the same request', async () => {
    await seedPromotion('o00');
    // An earlier order of the customer whose line did take o00: it cannot be counted again.
    const lines = [priced(1, 4800)];
    await seedOrder(
      env,
      orderId('old'),
      storedOrder('pending', { createdBy: CUSTOMER_UID, lines }),
    );
    for (const uid of ['owner-a', 'dispatcher-a', 'driver-a', CUSTOMER_UID]) {
      await assertFails(
        updateDoc(doc(as(uid), promotionPath(A, 'o00')), {
          soldUnits: 1,
          lastOrderId: orderId('old'),
        }),
      );
    }
  });

  // Invariant 15: two orders at once for the last unit, exactly one goes through.
  it('two customers ordering the last unit at once: exactly one wins', async () => {
    await seedPromotion('o00', { totalUnits: 3, soldUnits: 2 });
    await seedProfile(env, 'customer-2');
    const take = (uid: string, label: string) =>
      placeOrder(verified(env, uid), {
        id: orderId(label),
        order: newOrder(uid, { lines: [priced(1, 4800)] }),
        contact: newContact(uid, {}, INSIDE),
        promotions: { o00: { soldUnits: 3 } },
      });
    const outcomes = await Promise.allSettled([
      take(CUSTOMER_UID, 'race1'),
      take('customer-2', 'race2'),
    ]);
    expect(outcomes.filter((outcome) => outcome.status === 'fulfilled')).toHaveLength(1);
  });
});

// --------------------------------------------------------------------------------------------
// The heaviest orders with promotions: they guard the limits of expressions and reads of the
// rules of the order, its entry, its contact and the promotion (PLAN §11, 2026-12-13).
describe(`the heaviest orders with promotions (${MAX_ORDER_LINES} lines)`, () => {
  const SIX = ['p00', 'p03', 'p04', 'p05', 'p06', 'p07'];
  const longestContact = newContact(CUSTOMER_UID, {
    customerName: 'Ñ'.repeat(80),
    address: { point: INSIDE, line: 'Á'.repeat(160), reference: 'É'.repeat(160) },
  });

  beforeEach(async () => {
    await setMaxCylinders(MAX_ORDER_LINES);
  });

  it('one percentage on six products, each line at its price', async () => {
    await seedPromotion('o00', {
      type: 'percentOff',
      priceSource: undefined,
      priceCents: undefined,
      percent: 10,
      productIds: SIX,
      maxUnitsPerOrder: 6,
    });
    const lines = SIX.map((productId) => priced(1, 4680, 'o00', { productId }));
    await assertSucceeds(
      placeOrder(customer(), {
        order: newOrder(CUSTOMER_UID, { lines }),
        contact: longestContact,
        promotions: { o00: { soldUnits: 6 } },
      }),
    );
  });

  it('the same by phone, taken by the dispatcher (its entry costs the most)', async () => {
    await seedPromotion('o00', {
      type: 'percentOff',
      priceSource: undefined,
      priceCents: undefined,
      percent: 10,
      productIds: SIX,
      maxUnitsPerOrder: 6,
    });
    const lines = SIX.map((productId) => priced(1, 4680, 'o00', { productId }));
    await assertSucceeds(
      orderByPhone('dispatcher-a', 'dispatcher', { lines, promotions: { o00: { soldUnits: 6 } } }),
    );
  });

  it('three "lleva 2, paga 1" pairs, each of its own promotion', async () => {
    const pairs = ['o00', 'o01', 'o02'];
    for (const [index, slot] of pairs.entries()) {
      await seedPromotion(slot, {
        type: 'buyXPayY',
        priceSource: undefined,
        priceCents: undefined,
        buyUnits: 2,
        payUnits: 1,
        productIds: [SIX[index]],
        totalUnits: 20,
      });
    }
    const lines = pairs.flatMap((slot, index) => [
      priced(1, 5200, slot, { productId: SIX[index] }),
      priced(1, 0, slot, { productId: SIX[index] }),
    ]);
    await assertSucceeds(
      placeOrder(customer(), {
        order: newOrder(CUSTOMER_UID, { lines }),
        contact: longestContact,
        promotions: Object.fromEntries(pairs.map((slot) => [slot, { soldUnits: 2 }])),
      }),
    );
  });

  // User 2026-12-13: cancelling gives the units back. The office cancels with the most reads
  // (member, control, entry) and three promotions; these guard the order's rule and the
  // promotion's (PLAN §11).
  describe('cancelled by the office with three "lleva 2, paga 1" pairs', () => {
    const pairs = ['o00', 'o01', 'o02'];
    const lines = pairs.flatMap((slot, index) => [
      priced(1, 5200, slot, { productId: SIX[index] }),
      priced(1, 0, slot, { productId: SIX[index] }),
    ]);
    const seedPairs = async (change: Record<string, unknown> = {}) => {
      for (const [index, slot] of pairs.entries()) {
        await seedPromotion(slot, {
          type: 'buyXPayY',
          priceSource: undefined,
          priceCents: undefined,
          buyUnits: 2,
          payUnits: 1,
          productIds: [SIX[index]],
          totalUnits: 20,
          soldUnits: 2,
          ...change,
        });
      }
    };

    it('gives each promotion its units back', async () => {
      await seedPairs();
      await seedTakenOrder('heavy', 'arrived', lines);
      await assertSucceeds(
        cancel('dispatcher-a', 'dispatcher', 'heavy', 'arrived', {
          promotions: Object.fromEntries(pairs.map((slot) => [slot, { soldUnits: 0 }])),
        }),
      );
    });

    it('gives nothing back where nobody can take them (every read of the rule)', async () => {
      await seedPairs(SWITCHED_OFF);
      await seedTakenOrder('heavy2', 'arrived', lines);
      await assertSucceeds(cancel('owner-a', 'owner', 'heavy2', 'arrived'));
    });

    it('refuses giving back only two of the three', async () => {
      await seedPairs();
      await seedTakenOrder('heavy3', 'arrived', lines);
      await assertFails(
        cancel('owner-a', 'owner', 'heavy3', 'arrived', {
          promotions: { o00: { soldUnits: 0 }, o01: { soldUnits: 0 } },
        }),
      );
    });
  });
});

// --------------------------------------------------------------------------------------------
// PLAN 4.2 (user 2026-12-13): the title of the promotion, frozen in each line that names it.
describe('the title of the promotion frozen in the line', () => {
  it('takes the title the promotion has now, and refuses the one it had before', async () => {
    await seedPromotion('o00', { title: 'Semana del gas' });
    const named = (promotionTitle: string) => [priced(2, 4800, 'o00', { promotionTitle })];
    await assertFails(
      orderApp({
        lines: named(TITLE),
        promotions: { o00: { soldUnits: 2 } },
        id: orderId('ttl1'),
      }),
    );
    await assertSucceeds(
      orderApp({ lines: named('Semana del gas'), promotions: { o00: { soldUnits: 2 } } }),
    );
  });

  it.each([
    [
      'a title that is not the one of its promotion',
      priced(2, 4800, 'o00', { promotionTitle: 'Otra oferta' }),
    ],
    ['a promotion without its title', priced(2, 4800, 'o00', { promotionTitle: null })],
    ['a title that is not text', priced(2, 4800, 'o00', { promotionTitle: 7 })],
  ])('refuses %s', async (_case, tampered) => {
    await seedPromotion('o00');
    await assertFails(orderApp({ lines: [tampered], promotions: { o00: { soldUnits: 2 } } }));
  });

  it('refuses a line written without the field, as before it existed', async () => {
    await seedPromotion('o00');
    const { promotionTitle: _title, ...older } = priced(2, 4800);
    await assertFails(orderApp({ lines: [older], promotions: { o00: { soldUnits: 2 } } }));
    const { promotionTitle: _none, ...listed } = priced(1, 5200, null);
    await assertFails(orderApp({ lines: [listed] }));
  });

  it('refuses a title on a line at list price, also by phone', async () => {
    const faked = [priced(1, 5200, null, { promotionTitle: 'Oferta del día' })];
    await assertFails(orderApp({ lines: faked }));
    await assertFails(orderByPhone('dispatcher-a', 'dispatcher', { lines: faked }));
  });

  it('refuses the title of a promotion of B in an order of A', async () => {
    await seedPromotion('o00', { title: 'Semana del gas' }, B);
    await seedPromotion('o00');
    await assertFails(
      orderApp({
        lines: [priced(2, 4800, 'o00', { promotionTitle: 'Semana del gas' })],
        promotions: { o00: { soldUnits: 2 } },
      }),
    );
  });

  it('nobody rewrites it afterwards, not even while cancelling', async () => {
    await seedPromotion('o00', { soldUnits: 2 });
    await seedTakenOrder('ttl2', 'pending', [priced(2, 4800)]);
    await assertFails(
      cancel('owner-a', 'owner', 'ttl2', 'pending', {
        promotions: { o00: { soldUnits: 0 } },
        patch: { lines: [priced(2, 4800, 'o00', { promotionTitle: 'Otra oferta' })] },
      }),
    );
    await assertSucceeds(
      cancel('owner-a', 'owner', 'ttl2', 'pending', { promotions: { o00: { soldUnits: 0 } } }),
    );
  });
});

// --------------------------------------------------------------------------------------------
// PLAN 4.2 (user 2026-12-13): cancelling gives each promotion its units back, in the same request.
describe('cancelling an order gives its units back to each promotion', () => {
  beforeEach(async () => {
    await seedPromotion('o00', { soldUnits: 5 });
    await seedTakenOrder('back', 'pending', [priced(2, 4800)]);
  });

  it('the customer cancels its pending order and soldUnits goes down by its units', async () => {
    await assertSucceeds(
      cancel(CUSTOMER_UID, 'customer', 'back', 'pending', {
        promotions: { o00: { soldUnits: 3 } },
      }),
    );
  });

  it.each([
    ['owner-a', 'owner', 'pending'],
    ['dispatcher-a', 'dispatcher', 'onTheWay'],
    ['owner-a', 'owner', 'arrived'],
  ] as const)(
    '%s cancels a %s order of its distributor and gives the units back',
    async (uid, byRole, from) => {
      await seedTakenOrder('back2', from, [priced(2, 4800)]);
      await assertSucceeds(
        cancel(uid, byRole, 'back2', from, { promotions: { o00: { soldUnits: 3 } } }),
      );
    },
  );

  it.each([
    [CUSTOMER_UID, 'customer'],
    ['owner-a', 'owner'],
    ['dispatcher-a', 'dispatcher'],
  ])(
    'refuses %s cancelling without giving back the units of a live promotion',
    async (uid, byRole) => {
      await assertFails(cancel(uid, byRole, 'back', 'pending'));
    },
  );

  it.each([
    ['too few', 4],
    ['too many', 2],
    ['below zero', -1],
    ['none', 5],
  ])('refuses giving back %s units', async (_case, soldUnits) => {
    await assertFails(
      cancel(CUSTOMER_UID, 'customer', 'back', 'pending', { promotions: { o00: { soldUnits } } }),
    );
  });

  // The promotion names an earlier cancelled order: that is not this order giving its units back.
  it('refuses keeping the units when the promotion names an earlier cancellation', async () => {
    await seedPromotion('o00', { soldUnits: 5, lastCancelledOrderId: orderId('earlier') });
    await assertFails(cancel(CUSTOMER_UID, 'customer', 'back', 'pending'));
  });

  it('refuses a write that changes anything else of the promotion', async () => {
    await assertFails(
      cancel(CUSTOMER_UID, 'customer', 'back', 'pending', {
        promotions: { o00: { soldUnits: 3, title: 'Otra cosa' } },
      }),
    );
  });

  it('refuses giving back for another order than the one cancelled', async () => {
    await seedTakenOrder('back3', 'pending', [priced(2, 4800)]);
    await assertFails(
      cancel(CUSTOMER_UID, 'customer', 'back', 'pending', {
        promotions: { o00: { soldUnits: 3, lastCancelledOrderId: orderId('back3') } },
      }),
    );
  });

  it.each([
    ['switched off', SWITCHED_OFF],
    ['ended', { endsAt: hoursFromNow(-0.1) }],
    // Created after the order: its slot holds another promotion now.
    ['of a reused slot', { createdAt: hoursFromNow(-0.2), startsAt: hoursFromNow(-0.2) }],
  ])(
    'lets the cancellation keep the units where nobody can take them: %s',
    async (_case, change) => {
      await seedPromotion('o00', { soldUnits: 5, ...change });
      await assertSucceeds(cancel(CUSTOMER_UID, 'customer', 'back', 'pending'));
    },
  );

  it('refuses giving the units to the promotion of a reused slot', async () => {
    await seedPromotion('o00', {
      soldUnits: 5,
      createdAt: hoursFromNow(-0.2),
      startsAt: hoursFromNow(-0.2),
    });
    await assertFails(
      cancel('owner-a', 'owner', 'back', 'pending', { promotions: { o00: { soldUnits: 3 } } }),
    );
  });

  // The customer of a read-only distributor still cancels (user 2026-10-16), and cannot read its
  // promotions (they are public only while it takes orders): nothing is demanded back.
  it('lets the customer of a read-only distributor cancel without giving back', async () => {
    const d = WORLD.suspended.d;
    await seedPromotion('o00', { soldUnits: 5 }, d);
    await seedTakenOrder('susp', 'pending', [priced(2, 4800)], d);
    await assertSucceeds(cancel(CUSTOMER_UID, 'customer', 'susp', 'pending', { d }));
  });

  it('nobody lowers soldUnits without cancelling the order in the same request', async () => {
    for (const uid of ['owner-a', 'dispatcher-a', 'driver-a', CUSTOMER_UID]) {
      await assertFails(
        updateDoc(doc(as(uid), promotionPath(A, 'o00')), {
          soldUnits: 3,
          lastCancelledOrderId: orderId('back'),
        }),
      );
    }
  });

  it('gives the units back only once', async () => {
    await assertSucceeds(
      cancel(CUSTOMER_UID, 'customer', 'back', 'pending', {
        promotions: { o00: { soldUnits: 3 } },
      }),
    );
    // The order stays cancelled: naming it again, or as cancelled long ago, gives nothing.
    await seedTakenOrder('old', 'cancelled', [priced(2, 4800)]);
    for (const named of ['back', 'old']) {
      await assertFails(
        updateDoc(doc(customer(), promotionPath(A, 'o00')), {
          soldUnits: 1,
          lastCancelledOrderId: orderId(named),
        }),
      );
    }
  });

  it('refuses a driver cancelling, with or without the units', async () => {
    await seedTakenOrder('drv', 'onTheWay', [priced(2, 4800)]);
    await assertFails(
      cancel('driver-a', 'driver', 'drv', 'onTheWay', { promotions: { o00: { soldUnits: 3 } } }),
    );
  });

  it("refuses B's owner giving back units of A's promotion with an order of B", async () => {
    // B's own promotion is switched off: the cancellation of B needs nothing back.
    await seedPromotion('o00', { soldUnits: 5, ...SWITCHED_OFF }, B);
    await seedTakenOrder('ordB', 'pending', [priced(2, 4800)], B);
    await assertFails(
      cancel('owner-b', 'owner', 'ordB', 'pending', {
        d: B,
        promotions: { o00: { soldUnits: 3 } },
        promotionsIn: A,
      }),
    );
  });

  it("refuses an order of A giving units back to B's promotion", async () => {
    // A's promotion is switched off: the cancellation of A needs nothing back.
    await seedPromotion('o00', { soldUnits: 5, ...SWITCHED_OFF });
    await seedPromotion('o00', { soldUnits: 5 }, B);
    await assertFails(
      cancel(CUSTOMER_UID, 'customer', 'back', 'pending', {
        promotions: { o00: { soldUnits: 3 } },
        promotionsIn: B,
      }),
    );
  });
});
