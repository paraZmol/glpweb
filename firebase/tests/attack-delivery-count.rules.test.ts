// Attacks on how a delivery counts its units in the shift (addsTheOrder in firestore.rules): the
// right total handed to the wrong product, and values that are no count at all. The driver here
// sends what a modified client would; every case ends with the right count passing, so a refusal
// cannot come from a broken setup.
import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { serverTimestamp } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { createEnv, seedWorld, verified, WORLD } from './helpers';
import {
  line,
  logEntry,
  moveOrder,
  orderId,
  seedCatalog,
  seedDrivers,
  seedOrder,
  seedShiftOf,
  storedOrder,
} from './order-helpers';
import { seedFleet } from './shift-helpers';

const PRODUCTS = ['p00', 'p01', 'p03', 'p04', 'p05', 'p06'];
const APPROVED = Object.fromEntries(PRODUCTS.map((productId) => [productId, 60]));
/** Sold before: a product of every order, and one that no order here names. */
const SOLD: Record<string, number> = { p00: 3, p07: 2 };

/** Each letter is the product of one line; its units double, so no two sums are alike. */
const BASKETS = ['ab', 'aab', 'abb', 'abca', 'abcbc', 'abcdef', 'abccba', 'abcdea', 'aabbcc'];

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await createEnv('attack-delivery-count');
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await seedWorld(env);
  await seedFleet(env);
  await seedCatalog(env, WORLD.a.d);
  await seedDrivers(env);
  await seedShiftOf(env, 'driver-a', { approvedLoad: { ...APPROVED, p07: 60 }, soldLoad: SOLD });
});

const linesOf = (basket: string) =>
  [...basket].map((letter, index) =>
    line({ productId: PRODUCTS[letter.charCodeAt(0) - 97], quantity: 2 ** index }),
  );

/** What the shift has sold once the order of `basket` is delivered. */
function rightCount(basket: string): Record<string, number> {
  const count = { ...SOLD };
  for (const { productId, quantity } of linesOf(basket)) {
    count[String(productId)] = (count[String(productId)] ?? 0) + Number(quantity);
  }
  return count;
}

/** driver-a delivers `id` writing `soldLoad`, of any type, as the counter of its shift. */
const deliver = (id: string, soldLoad: unknown) =>
  moveOrder(verified(env, 'driver-a'), {
    id,
    patch: {
      status: 'delivered',
      deliveredAt: serverTimestamp(),
      payment: { method: 'yape', amountCents: 10400 },
    },
    entry: logEntry({
      from: 'arrived',
      to: 'delivered',
      byUid: 'driver-a',
      byRole: 'driver',
      driverUid: 'driver-a',
    }),
    count: { patch: { soldLoad } },
  });

describe('a delivery counts each product by itself', () => {
  it.each(BASKETS)('refuses the right total on the wrong product, lines %s', async (basket) => {
    const id = orderId('basket');
    await seedOrder(env, id, storedOrder('arrived', { lines: linesOf(basket) }));
    const right = rightCount(basket);
    const units = (productId: string) => right[productId] ?? 0;
    const named = [...new Set(linesOf(basket).map(({ productId }) => String(productId)))];
    for (const from of named) {
      for (const to of [...named, 'p07']) {
        if (from === to) continue;
        const moved = { [from]: units(from) - 1, [to]: units(to) + 1 };
        await assertFails(deliver(id, { ...right, ...moved }));
      }
    }
    await assertSucceeds(deliver(id, right));
  });
});

describe('a delivery writes a count and nothing else', () => {
  const right = rightCount('abca');
  const ATTACKS: [string, unknown][] = [
    ['a text', { ...right, p01: '2' }],
    ['half a cylinder more', { ...right, p01: 2.5 }],
    ['null', { ...right, p01: null }],
    ['not a number', { ...right, p01: Number.NaN }],
    ['a negative count', { ...right, p01: -2 }],
    ['a key that is no product', { ...right, note: 1 }],
    ['a product the order does not name, at 0', { ...right, p04: 0 }],
    ['the product sold before left out', { p00: right.p00, p01: right.p01, p03: right.p03 }],
    ['a product of the order left out', { p00: right.p00, p03: right.p03, p07: right.p07 }],
    ['no map at all', null],
  ];

  it.each(ATTACKS)('refuses %s', async (_name, soldLoad) => {
    const id = orderId('junk');
    await seedOrder(env, id, storedOrder('arrived', { lines: linesOf('abca') }));
    await assertFails(deliver(id, soldLoad));
    await assertSucceeds(deliver(id, right));
  });
});
