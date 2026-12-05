// PLAN 4.4, user's decision of 2026-12-05 (§11): the owner or the dispatcher blocks an account at
// their distributor; that account places no app order there any more. Phone orders, cancelling
// and rating are untouched, other distributors know nothing of it, and the account cannot read
// whether it is blocked.
import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  BLOCK_REASON_MAX_LENGTH,
  BLOCKED_CUSTOMERS_QUERY_LIMIT,
} from '../../src/domain/customers/blocking';
import {
  anonymous,
  createEnv,
  CUSTOMER_UID,
  type Db,
  memberDoc,
  seedDoc,
  seedProfile,
  seedWorld,
  verified,
  without,
  WORLD,
} from './helpers';
import {
  logEntry,
  moveOrder,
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
const SUSPENDED = WORLD.suspended.d;
const OTHER_CUSTOMER = 'customer-2';
/** A delivered app order of the customer in A: where the office decides to block it. */
const ORDER_A = orderId('blockA');
const PHONE_ORDER_A = orderId('blockPhone');
const OTHER_ORDER_A = orderId('blockOther');
const ORDER_SUSPENDED = orderId('blockSusp');
const ORDER_B = orderId('blockB');
const PAST = Timestamp.fromDate(new Date('2026-02-01T12:00:00Z'));

const as = (uid: string) => verified(env, uid);
const blockPath = (d: string, uid: string) => `distributors/${d}/blockedCustomers/${uid}`;

/** A block as the repository writes it. */
function newBlock(by: string, change: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    orderId: ORDER_A,
    blockedBy: by,
    blockedAt: serverTimestamp(),
    reason: null,
    ...change,
  };
}

const block = (db: Db, data: Record<string, unknown>, d = A, uid = CUSTOMER_UID) =>
  setDoc(doc(db, blockPath(d, uid)), data);

/** A block already stored, the rules off. */
const seedBlock = (d = A, uid = CUSTOMER_UID, orderOf = ORDER_A) =>
  seedDoc(env, blockPath(d, uid), {
    orderId: orderOf,
    blockedBy: 'owner-a',
    blockedAt: PAST,
    reason: 'Pedidos que nunca se recibieron',
  });

const listBlocks = (db: Db, d = A, cap = BLOCKED_CUSTOMERS_QUERY_LIMIT) =>
  getDocs(
    query(collection(db, `distributors/${d}/blockedCustomers`), orderBy('blockedAt'), limit(cap)),
  );

const placeApp = (d = A, id = orderId('fresh')) =>
  placeOrder(as(CUSTOMER_UID), { d, id, order: newOrder(CUSTOMER_UID) });

beforeAll(async () => {
  env = await createEnv('blocked-customers');
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await seedWorld(env);
  await seedCatalog(env, A);
  await seedCatalog(env, B);
  await seedProfile(env, OTHER_CUSTOMER);
  await seedOrder(env, ORDER_A, storedOrder('delivered'));
  await seedOrder(
    env,
    PHONE_ORDER_A,
    storedOrder('delivered', { origin: 'phone', customerUid: null, createdBy: 'owner-a' }),
  );
  await seedOrder(
    env,
    OTHER_ORDER_A,
    storedOrder('delivered', { customerUid: OTHER_CUSTOMER, createdBy: OTHER_CUSTOMER }),
  );
  await seedOrder(env, ORDER_SUSPENDED, storedOrder('delivered'), SUSPENDED);
  await seedOrder(env, ORDER_B, storedOrder('delivered'), B);
});

describe('blocking an account', () => {
  it.each(['owner-a', 'dispatcher-a'])(
    'lets %s block a customer of its distributor',
    async (uid) => {
      await assertSucceeds(block(as(uid), newBlock(uid)));
    },
  );

  it('takes a reason of visible text up to the cap', async () => {
    const reason = 'a'.repeat(BLOCK_REASON_MAX_LENGTH);
    await assertSucceeds(block(as('owner-a'), newBlock('owner-a', { reason })));
  });

  it('lets the owner block while the distributor is read-only: it protects it', async () => {
    const owner = 'owner-suspended';
    await assertSucceeds(
      block(as(owner), newBlock(owner, { orderId: ORDER_SUSPENDED }), SUSPENDED),
    );
  });

  it.each([
    ['a driver of it', 'driver-a'],
    ['the customer itself', CUSTOMER_UID],
    ['another customer', OTHER_CUSTOMER],
    ['the owner of another distributor', 'owner-b'],
    ['the dispatcher of another distributor', 'dispatcher-b'],
    ['a platform admin', 'admin'],
  ])('refuses %s', async (_who, uid) => {
    await assertFails(block(as(uid), newBlock(uid)));
  });

  it('refuses a dispatcher that was switched off', async () => {
    await seedDoc(
      env,
      `distributors/${A}/members/dispatcher-off`,
      memberDoc(A, 'dispatcher-off', 'dispatcher', {
        active: false,
        createdAt: PAST,
        updatedAt: PAST,
      }),
    );
    await assertFails(block(as('dispatcher-off'), newBlock('dispatcher-off')));
  });

  it('refuses a visitor', async () => {
    await assertFails(block(anonymous(env), newBlock('owner-a')));
  });

  it.each([
    ['signed by another', { blockedBy: 'dispatcher-a' }],
    ['dated by the client', { blockedAt: Timestamp.now() }],
    ['with an empty reason', { reason: '' }],
    ['with a reason past the cap', { reason: 'a'.repeat(BLOCK_REASON_MAX_LENGTH + 1) }],
    ['with a reason of invisible characters', { reason: String.fromCharCode(0x200b) }],
    ['with a reason that hides a control character', { reason: `No${String.fromCharCode(7)}` }],
    ['with a reason that is not text', { reason: 5 }],
    ['with an extra field', { customerName: 'I. Cliente' }],
    ['from an order of another account', { orderId: OTHER_ORDER_A }],
    ['from a phone order (no account)', { orderId: PHONE_ORDER_A }],
    ['from an order that does not exist', { orderId: orderId('missing') }],
    ['from an order of another distributor', { orderId: ORDER_B }],
    ['from an id that is not an automatic id', { orderId: 'short' }],
  ])('refuses a block %s', async (_case, change) => {
    await assertFails(block(as('owner-a'), newBlock('owner-a', change)));
  });

  it.each(['orderId', 'blockedBy', 'blockedAt', 'reason'])(
    'refuses a block without %s',
    async (field) => {
      await assertFails(block(as('owner-a'), without(newBlock('owner-a'), field)));
    },
  );

  it('refuses rewriting a block, also its reason', async () => {
    await seedBlock();
    await assertFails(
      updateDoc(doc(as('owner-a'), blockPath(A, CUSTOMER_UID)), { reason: 'Otro motivo' }),
    );
    await assertFails(block(as('owner-a'), newBlock('owner-a', { reason: 'Otro motivo' })));
  });

  it('refuses the owner of B blocking in A, even naming an order of B', async () => {
    await assertFails(block(as('owner-b'), newBlock('owner-b', { orderId: ORDER_B })));
  });
});

describe('reading the blocks', () => {
  beforeEach(async () => {
    await seedBlock();
  });

  it.each(['owner-a', 'dispatcher-a'])('lets %s read and list them', async (uid) => {
    await assertSucceeds(getDoc(doc(as(uid), blockPath(A, CUSTOMER_UID))));
    await assertSucceeds(listBlocks(as(uid)));
  });

  it('lets the office read them while read-only', async () => {
    await seedBlock(SUSPENDED, CUSTOMER_UID, ORDER_SUSPENDED);
    const owner = as('owner-suspended');
    await assertSucceeds(getDoc(doc(owner, blockPath(SUSPENDED, CUSTOMER_UID))));
    await assertSucceeds(listBlocks(owner, SUSPENDED));
  });

  it('refuses a list without a limit or past 50', async () => {
    const office = as('owner-a');
    await assertFails(getDocs(collection(office, `distributors/${A}/blockedCustomers`)));
    await assertFails(listBlocks(office, A, BLOCKED_CUSTOMERS_QUERY_LIMIT + 1));
  });

  // The account is not told: a refused order says only that it could not be sent.
  it('refuses the blocked account itself, whether it is blocked or not', async () => {
    await assertFails(getDoc(doc(as(CUSTOMER_UID), blockPath(A, CUSTOMER_UID))));
    await assertFails(getDoc(doc(as(OTHER_CUSTOMER), blockPath(A, OTHER_CUSTOMER))));
    await assertFails(listBlocks(as(CUSTOMER_UID)));
  });

  it.each([
    ['a driver of it', 'driver-a'],
    ['the owner of another distributor', 'owner-b'],
    ['the dispatcher of another distributor', 'dispatcher-b'],
    ['a platform admin', 'admin'],
  ])('refuses %s', async (_who, uid) => {
    await assertFails(getDoc(doc(as(uid), blockPath(A, CUSTOMER_UID))));
    await assertFails(listBlocks(as(uid)));
  });

  it('refuses a visitor', async () => {
    await assertFails(getDoc(doc(anonymous(env), blockPath(A, CUSTOMER_UID))));
    await assertFails(listBlocks(anonymous(env)));
  });
});

describe('lifting a block', () => {
  beforeEach(async () => {
    await seedBlock();
  });

  it.each(['owner-a', 'dispatcher-a'])('lets %s lift it', async (uid) => {
    await assertSucceeds(deleteDoc(doc(as(uid), blockPath(A, CUSTOMER_UID))));
  });

  it('refuses it while read-only: it opens the app to that account again', async () => {
    await seedBlock(SUSPENDED, CUSTOMER_UID, ORDER_SUSPENDED);
    await assertFails(deleteDoc(doc(as('owner-suspended'), blockPath(SUSPENDED, CUSTOMER_UID))));
  });

  it.each([
    ['a driver of it', 'driver-a'],
    ['the blocked account itself', CUSTOMER_UID],
    ['the owner of another distributor', 'owner-b'],
    ['a platform admin', 'admin'],
  ])('refuses %s', async (_who, uid) => {
    await assertFails(deleteDoc(doc(as(uid), blockPath(A, CUSTOMER_UID))));
  });
});

describe('a blocked account ordering', () => {
  beforeEach(async () => {
    await seedBlock();
  });

  it('places no app order at the distributor that blocked it', async () => {
    await assertFails(placeApp());
  });

  it('still orders from another distributor', async () => {
    await assertSucceeds(placeApp(B));
  });

  it('orders again once the block is lifted', async () => {
    await assertSucceeds(deleteDoc(doc(as('dispatcher-a'), blockPath(A, CUSTOMER_UID))));
    await assertSucceeds(placeApp());
  });

  it('leaves other accounts ordering there', async () => {
    await assertSucceeds(
      placeOrder(as(OTHER_CUSTOMER), {
        id: orderId('other'),
        order: newOrder(OTHER_CUSTOMER),
      }),
    );
  });

  it('still lets the office take a phone order for that person', async () => {
    await assertSucceeds(
      placeOrder(as('dispatcher-a'), {
        id: orderId('call'),
        order: phoneOrder('dispatcher-a'),
        byRole: 'dispatcher',
      }),
    );
  });

  it('still lets the account cancel its pending order', async () => {
    const id = orderId('blockPend');
    await seedOrder(env, id, storedOrder('pending'));
    await assertSucceeds(
      moveOrder(as(CUSTOMER_UID), {
        id,
        patch: {
          status: 'cancelled',
          cancelledAt: serverTimestamp(),
          cancellation: { reason: 'customerRequest' },
        },
        entry: logEntry({ from: 'pending', to: 'cancelled', reason: 'customerRequest' }),
      }),
    );
  });

  it('still lets the account rate its delivered order', async () => {
    await assertSucceeds(
      updateDoc(doc(as(CUSTOMER_UID), `distributors/${A}/orders/${ORDER_A}`), {
        rating: 4,
        updatedAt: serverTimestamp(),
      }),
    );
  });
});
