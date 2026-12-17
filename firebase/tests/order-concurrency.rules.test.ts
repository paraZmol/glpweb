// PLAN 4.2 and 4.3 at the busiest hour: many people order from the same distributor at the same
// moment (PLAN §11, 2026-12-17). Measured against the emulator before the change:
// - An order at list price writes only documents of its own (the order, its contact, its first log
//   entry, the customer's liveOrders) and only READS what every order shares (the profile, the
//   products): 80 at once all went through, also while the profile was being rewritten.
// - The same promotion taken by several at once did NOT: each order wrote `soldUnits` as the
//   number it read plus its units, the rules judge that against the number stored at the moment of
//   writing, and every order but the first was refused with permission-denied (24 of 25), which
//   the SDK never retries and the form shows as "No pudimos enviar tu pedido".
// Since then the order adds its units with increment() (src/data/order-promotions.ts): the rules
// see the stored number plus those units, and a transaction whose reading went stale is only
// retried. Each customer here runs what placeAppOrder runs (src/data/orders-repo.ts).
import { assertFails, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import {
  doc,
  getDoc,
  increment,
  runTransaction,
  serverTimestamp,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createEnv,
  daysFromNow,
  productPath,
  promotionDoc,
  promotionPath,
  seedDoc,
  seedProfile,
  seedWorld,
  verified,
  WORLD,
} from './helpers';
import {
  autoId,
  contactPath,
  entryPath,
  line,
  livePath,
  logEntry,
  moveOrder,
  newContact,
  newOrder,
  orderPath,
  seedCatalog,
  seedOrder,
  storedOrder,
} from './order-helpers';

let env: RulesTestEnvironment;
const A = WORLD.a.d;
/** Customers ordering at the same moment. */
const AT_ONCE = 25;
const HOUR_MS = 3_600_000;
const hoursFromNow = (hours: number) => Timestamp.fromMillis(Date.now() + hours * HOUR_MS);

/** One unit of p00 at the S/ 48.00 of `promotionDoc`, with its title. */
const PROMOTED_LINE = line({
  quantity: 1,
  unitPriceCents: 4800,
  discountCents: 400,
  promotionId: 'o00',
  promotionTitle: 'Precio especial',
});

beforeAll(async () => {
  env = await createEnv('order-concurrency');
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await seedWorld(env);
  await seedCatalog(env, A);
});

const customerUid = (n: number) => `rush-customer-${String(n).padStart(2, '0')}`;
const label = (prefix: string, n: number) => autoId(`${prefix}${String(n).padStart(2, '0')}`);
const everyone = (count: number) => Array.from({ length: count }, (_, n) => n);

async function seedCustomers(count: number): Promise<void> {
  for (const n of everyone(count)) await seedProfile(env, customerUid(n));
}

/** A live promotion of p00 since an hour ago, with the price lock of p00 reaching its end. */
async function seedPromotion(change: Record<string, unknown> = {}): Promise<void> {
  const anHourAgo = hoursFromNow(-1);
  await seedDoc(
    env,
    promotionPath(A, 'o00'),
    promotionDoc({ startsAt: anHourAgo, createdAt: anHourAgo, updatedAt: anHourAgo, ...change }),
  );
  await env.withSecurityRulesDisabled((context) =>
    updateDoc(doc(context.firestore(), productPath(A, 'p00')), { promotedUntil: daysFromNow(30) }),
  );
}

/**
 * The transaction of placeAppOrder for customer `n`: it reads the profile, its liveOrders, the
 * product and, when it takes the promotion, the promotion; then it writes. Resolves with the id.
 */
async function placeAtOnce(n: number, takesPromotion = false): Promise<string> {
  const uid = customerUid(n);
  const db = verified(env, uid);
  const id = label('Rush', n);
  const entry = label('EntRush', n);
  const lines = takesPromotion ? [PROMOTED_LINE] : [line({ quantity: 1 })];
  await runTransaction(db, async (tx) => {
    await tx.get(doc(db, `distributors/${A}`));
    await tx.get(doc(db, livePath(A, uid)));
    await tx.get(doc(db, productPath(A, 'p00')));
    if (takesPromotion) await tx.get(doc(db, promotionPath(A, 'o00')));
    tx.set(doc(db, orderPath(A, id)), { lastEntryId: entry, ...newOrder(uid, { lines }) });
    tx.set(doc(db, contactPath(A, id)), newContact(uid));
    tx.set(doc(db, entryPath(A, id, entry)), logEntry({ byUid: uid }));
    if (takesPromotion) {
      tx.update(doc(db, promotionPath(A, 'o00')), { soldUnits: increment(1), lastOrderId: id });
    }
    tx.set(doc(db, livePath(A, uid)), { orderId: id, updatedAt: serverTimestamp() });
  });
  return id;
}

const reasonOf = (error: unknown) => {
  const { code, message } = error as { code?: string; message?: string };
  return `${code ?? 'no code'}: ${(message ?? String(error)).slice(0, 200)}`;
};

const refusedOf = (results: PromiseSettledResult<unknown>[]) =>
  results.flatMap((result) => (result.status === 'rejected' ? [reasonOf(result.reason)] : []));

async function stored(path: string): Promise<Record<string, unknown> | undefined> {
  let data: Record<string, unknown> | undefined;
  await env.withSecurityRulesDisabled(async (context) => {
    data = (await getDoc(doc(context.firestore(), path))).data();
  });
  return data;
}

describe('many customers ordering from the same distributor at once', () => {
  it('places every order at list price: none is refused or lost because of the others', async () => {
    await seedCustomers(AT_ONCE);

    const results = await Promise.allSettled(everyone(AT_ONCE).map((n) => placeAtOnce(n)));

    expect(refusedOf(results)).toEqual([]);
    for (const n of everyone(AT_ONCE)) {
      expect(await stored(orderPath(A, label('Rush', n))), `order ${n}`).toBeDefined();
    }
  });

  it('places every order that takes the same promotion, and soldUnits counts each unit once', async () => {
    await seedCustomers(AT_ONCE);
    await seedPromotion();

    const results = await Promise.allSettled(everyone(AT_ONCE).map((n) => placeAtOnce(n, true)));

    expect(refusedOf(results)).toEqual([]);
    expect((await stored(promotionPath(A, 'o00')))?.soldUnits).toBe(AT_ONCE);
  });

  it('never sells past the total cap, however many take the last units at once', async () => {
    const cap = 5;
    await seedCustomers(12);
    await seedPromotion({ totalUnits: cap, soldUnits: 0 });

    const results = await Promise.allSettled(everyone(12).map((n) => placeAtOnce(n, true)));

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(cap);
    expect((await stored(promotionPath(A, 'o00')))?.soldUnits).toBe(cap);
  });

  it('gives back the units of orders cancelled at once, each once', async () => {
    const count = 10;
    await seedCustomers(count);
    await seedPromotion({ soldUnits: count });
    for (const n of everyone(count)) {
      const uid = customerUid(n);
      await seedOrder(
        env,
        label('Back', n),
        storedOrder('pending', {
          customerUid: uid,
          createdBy: uid,
          lines: [PROMOTED_LINE],
          totalCents: 4800,
          createdAt: hoursFromNow(-0.5),
        }),
      );
    }

    const results = await Promise.allSettled(
      everyone(count).map((n) =>
        moveOrder(verified(env, customerUid(n)), {
          id: label('Back', n),
          patch: {
            status: 'cancelled',
            cancelledAt: serverTimestamp(),
            cancellation: { reason: 'customerRequest' },
          },
          entry: logEntry({
            from: 'pending',
            to: 'cancelled',
            byUid: customerUid(n),
            byRole: 'customer',
            reason: 'customerRequest',
          }),
          promotions: { o00: { soldUnits: increment(-1) } },
        }),
      ),
    );

    expect(refusedOf(results)).toEqual([]);
    expect((await stored(promotionPath(A, 'o00')))?.soldUnits).toBe(0);
  });

  it('refuses one order counting its units twice in the same request', async () => {
    await seedCustomers(1);
    await seedPromotion();
    const uid = customerUid(0);
    const db = verified(env, uid);
    const id = label('Twice', 0);
    const entry = label('EntTwice', 0);
    const batch = writeBatch(db);
    batch.set(doc(db, orderPath(A, id)), {
      lastEntryId: entry,
      ...newOrder(uid, { lines: [PROMOTED_LINE] }),
    });
    batch.set(doc(db, contactPath(A, id)), newContact(uid));
    batch.set(doc(db, entryPath(A, id, entry)), logEntry({ byUid: uid }));
    for (let write = 0; write < 2; write++) {
      batch.update(doc(db, promotionPath(A, 'o00')), { soldUnits: increment(1), lastOrderId: id });
    }
    batch.set(doc(db, livePath(A, uid)), { orderId: id, updatedAt: serverTimestamp() });

    await assertFails(batch.commit());
  });
});
