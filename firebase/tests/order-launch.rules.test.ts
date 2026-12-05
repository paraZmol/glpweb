// PLAN §11, 2026-12-05 — the launch switch of ordering from the app, in the rules. The build
// switch (src/lib/launch-switch.ts) only hides the screens; `platform/launch` is what stops an
// app order sent from the console. Phone orders, cancelling and rating do not look at it.
import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { deleteDoc, doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { MAX_ORDER_LINES } from '../../src/domain/orders/constants';
import {
  ADMIN_UID,
  anonymous,
  createEnv,
  CUSTOMER_UID,
  type Db,
  LAUNCH_PATH,
  seedDoc,
  seedWorld,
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
  orderId,
  orderPath,
  phoneOrder,
  placeOrder,
  seedCatalog,
  seedOrder,
  storedOrder,
} from './order-helpers';

let env: RulesTestEnvironment;
const A = WORLD.a.d;
const SIX_PRODUCTS = ['p00', 'p03', 'p04', 'p05', 'p06', 'p07'];

const customer = () => verified(env, CUSTOMER_UID);
const as = (uid: string) => verified(env, uid);
const placeApp = () => placeOrder(customer(), { order: newOrder(CUSTOMER_UID) });
const takeCall = (uid: string, byRole: string) =>
  placeOrder(as(uid), { id: orderId(`call${byRole}`), order: phoneOrder(uid), byRole });

/** The switch as the Admin SDK script would leave it, the rules off. */
const setLaunch = (data: Record<string, unknown>) => seedDoc(env, LAUNCH_PATH, data);
const removeLaunch = () =>
  env.withSecurityRulesDisabled((context) => deleteDoc(doc(context.firestore(), LAUNCH_PATH)));

beforeAll(async () => {
  env = await createEnv('order-launch');
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await seedWorld(env);
  await seedCatalog(env, A);
});

describe('orders from the app open (platform/launch ordersOpen: true)', () => {
  it('takes an app order as before', async () => {
    await assertSucceeds(placeApp());
  });

  // The heaviest app order: every line, each of another product, with the longest contact. It
  // guards the limits of expressions and reads of the order's rule (PLAN §11, 2026-12-05).
  it(`takes an app order of ${MAX_ORDER_LINES} lines with the longest contact`, async () => {
    await env.withSecurityRulesDisabled((context) =>
      updateDoc(doc(context.firestore(), `distributors/${A}`), {
        maxCylindersPerOrder: MAX_ORDER_LINES,
      }),
    );
    const lines = SIX_PRODUCTS.slice(0, MAX_ORDER_LINES).map((productId) =>
      line({ productId, quantity: 1 }),
    );
    const contact = newContact(CUSTOMER_UID, {
      customerName: 'Ñ'.repeat(80),
      address: { point: INSIDE, line: 'Á'.repeat(160), reference: 'É'.repeat(160) },
    });
    await assertSucceeds(
      placeOrder(customer(), { order: newOrder(CUSTOMER_UID, { lines }), contact }),
    );
  });
});

describe.each([
  ['closed', { ordersOpen: false }],
  ['not a yes', { ordersOpen: 'true' }],
  ['without the field', {}],
])('orders from the app with the switch %s', (_case, launch) => {
  beforeEach(async () => {
    await setLaunch(launch);
  });

  it('refuses an app order, also of a customer that could order before', async () => {
    await assertFails(placeApp());
  });

  it('still lets the owner and the dispatcher take a phone order (user, 2026-12-05)', async () => {
    await assertSucceeds(takeCall('owner-a', 'owner'));
    await assertSucceeds(takeCall('dispatcher-a', 'dispatcher'));
  });
});

describe('orders from the app without the launch document', () => {
  beforeEach(async () => {
    await removeLaunch();
  });

  it('counts as closed: refuses an app order', async () => {
    await assertFails(placeApp());
  });

  it('still lets the office take a phone order', async () => {
    await assertSucceeds(takeCall('owner-a', 'owner'));
  });
});

describe('what the switch does not stop', () => {
  beforeEach(async () => {
    await setLaunch({ ordersOpen: false });
  });

  it('lets a customer cancel its pending order', async () => {
    const id = orderId('pending');
    await seedOrder(env, id, storedOrder('pending'));
    await assertSucceeds(
      moveOrder(customer(), {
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

  it('lets a customer rate its delivered order', async () => {
    const id = orderId('delivered');
    await seedOrder(env, id, storedOrder('delivered'));
    await assertSucceeds(
      updateDoc(doc(customer(), orderPath(A, id)), { rating: 5, updatedAt: serverTimestamp() }),
    );
  });
});

describe('the launch document from the app', () => {
  const ACCOUNTS: [string, () => Db][] = [
    ['a visitor', () => anonymous(env)],
    ['a customer', () => customer()],
    ['an owner', () => as('owner-a')],
    ['a dispatcher', () => as('dispatcher-a')],
    ['a platform admin', () => as(ADMIN_UID)],
  ];

  it.each(ACCOUNTS)('%s cannot open, close or remove it', async (_who, db) => {
    await assertFails(setDoc(doc(db(), LAUNCH_PATH), { ordersOpen: true }));
    await assertFails(updateDoc(doc(db(), LAUNCH_PATH), { ordersOpen: false }));
    await assertFails(deleteDoc(doc(db(), LAUNCH_PATH)));
  });

  it.each(ACCOUNTS)('%s cannot create it where it is missing', async (_who, db) => {
    await removeLaunch();
    await assertFails(setDoc(doc(db(), LAUNCH_PATH), { ordersOpen: true }));
  });

  it.each(ACCOUNTS)('%s cannot read it (only the rules do)', async (_who, db) => {
    await assertFails(getDoc(doc(db(), LAUNCH_PATH)));
  });
});
