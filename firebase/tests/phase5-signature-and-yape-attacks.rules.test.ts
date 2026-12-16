// Attacks on the rules changes of 2026-12-16 (rules-breaker): Yape/Plin only with the
// distributor's own number (isPayment → hasYapePlin, PLAN §11) and the signed pause and resume of
// a shift (pausesOrResumes: pausedBy/pausedAt, resumedBy/resumedAt, privacy policy 0.10), plus a
// quick regression of the phase 5 invariants touched that day (30 s before delivered, a
// settlement is only created, the stock comes back once). The client is a modified one calling
// the SDK; every refusal is paired with the legitimate request passing from the same state, so it
// cannot come from a broken setup.
import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  deleteDoc,
  deleteField,
  doc,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  createEnv,
  type Db,
  editIdentity,
  MEMBER_NAME,
  movementPath,
  plantStockPath,
  SEEDED_YAPE_PLIN_PHONE,
  seedWorld,
  verified,
  verifiedThrough,
  WORLD,
} from './helpers';
import {
  entryId,
  entryPath,
  INACTIVE_DRIVER,
  logEntry,
  moveOrder,
  newOrder,
  OTHER_DRIVER,
  orderId,
  orderPath,
  phoneOrder,
  placeOrder,
  seedCatalog,
  seedDrivers,
  seedOrder,
  seedShiftOf,
  shiftOf,
  storedOrder,
} from './order-helpers';
import {
  approveShift,
  MOTO_COPY,
  newShift,
  odometerPath,
  openShift,
  returnIdOf,
  seedFleet,
  seedShift,
  settlementPath,
  shiftId,
  shiftPath,
  storedShift,
} from './shift-helpers';

let env: RulesTestEnvironment;
const A = WORLD.a.d;
const B = WORLD.b.d;
const SHIFT = shiftOf('driver-a');
const OLD = Timestamp.fromDate(new Date('2026-01-01T00:00:00Z'));
const TOTAL = 10400;
const YAPE = { method: 'yape', amountCents: TOTAL };
const PLIN = { method: 'plin', amountCents: TOTAL };
const CASH = { method: 'cash', amountCents: TOTAL, paidWithCents: 20000, changeCents: 9600 };
const as = (uid: string) => verified(env, uid);
const secondsAgo = (s: number) => Timestamp.fromMillis(Date.now() - s * 1000);
const secondsAhead = (s: number) => Timestamp.fromMillis(Date.now() + s * 1000);

beforeAll(async () => {
  env = await createEnv('phase5-signature-yape');
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await seedWorld(env);
  await seedFleet(env);
  await seedCatalog(env, A);
  await seedDrivers(env);
});

/** Sets fields of the public profile of `d` with the rules off. */
async function setProfile(d: string, change: Record<string, unknown>): Promise<void> {
  await env.withSecurityRulesDisabled((context) =>
    updateDoc(doc(context.firestore(), `distributors/${d}`), change),
  );
}

async function setControl(d: string, change: Record<string, unknown>): Promise<void> {
  await env.withSecurityRulesDisabled((context) =>
    updateDoc(doc(context.firestore(), `distributors/${d}/private/control`), change),
  );
}

interface Delivery {
  d?: string;
  id: string;
  uid?: string;
  driverUid?: string;
  shift?: string;
  payment: Record<string, unknown>;
  patch?: Record<string, unknown>;
}

/** The driver marks an arrived order delivered, with its log entry and its shift's count. */
function deliver(db: Db, delivery: Delivery): Promise<void> {
  const uid = delivery.uid ?? 'driver-a';
  return moveOrder(db, {
    d: delivery.d,
    id: delivery.id,
    patch: {
      status: 'delivered',
      deliveredAt: serverTimestamp(),
      payment: delivery.payment,
      ...delivery.patch,
    },
    entry: logEntry({
      from: 'arrived',
      to: 'delivered',
      byUid: uid,
      byRole: 'driver',
      driverUid: delivery.driverUid ?? uid,
    }),
    count: { shiftId: delivery.shift ?? SHIFT },
  });
}

// ------------------------------------------------------------------------------- Yape / Plin ----
describe('Yape/Plin: who may write the number', () => {
  it.each(['driver-a', 'dispatcher-a'])(
    '%s cannot write the Yape/Plin number, not even with the return to review',
    async (uid) => {
      await setProfile(A, { yapePlinPhone: null });
      await assertFails(editIdentity(as(uid), A, { yapePlinPhone: '900000077' }));
      await assertFails(
        updateDoc(doc(as(uid), `distributors/${A}`), {
          yapePlinPhone: '900000077',
          updatedAt: serverTimestamp(),
        }),
      );
      // The dispatcher's catalogue branch with the number slipped in.
      await assertFails(
        updateDoc(doc(as(uid), `distributors/${A}`), {
          brands: ['Marca Nueva'],
          yapePlinPhone: '900000077',
          updatedAt: serverTimestamp(),
        }),
      );
      await assertSucceeds(editIdentity(as('owner-a'), A, { yapePlinPhone: '900000077' }));
    },
  );

  it('the owner of B cannot write the number of A', async () => {
    await assertFails(editIdentity(as('owner-b'), A, { yapePlinPhone: '900000077' }));
  });

  it.each([
    ['with spaces', ' 900000077'],
    ['with a space inside', '900 000 077'],
    ['ten digits', '9000000777'],
    ['eight digits', '90000007'],
    ['a list', ['900000077']],
    ['a map', { number: '900000077' }],
    ['a boolean', true],
    ['with a newline', '900000077\n'],
  ])('the owner cannot write a number %s', async (_case, value) => {
    await assertFails(editIdentity(as('owner-a'), A, { yapePlinPhone: value }));
  });
});

describe('Yape/Plin: the number is the one stored before the delivery', () => {
  const ORDER = orderId('yp');

  beforeEach(async () => {
    await seedOrder(env, ORDER, storedOrder('arrived'));
  });

  it('a number set by the owner in the same batch as the delivery does not count', async () => {
    // One request carries one identity: the owner cannot deliver, and the driver cannot write
    // the number; the delivery reads the profile as it was before the request (get, not getAfter).
    await setProfile(A, { yapePlinPhone: null });
    const db = as('driver-a');
    const batch = writeBatch(db);
    batch.update(doc(db, `distributors/${A}`), {
      yapePlinPhone: '900000077',
      acceptingOrders: false,
      updatedAt: serverTimestamp(),
    });
    const entry = entryId('ypBatch');
    batch.update(doc(db, orderPath(A, ORDER)), {
      status: 'delivered',
      deliveredAt: serverTimestamp(),
      payment: YAPE,
      updatedAt: serverTimestamp(),
      lastEntryId: entry,
    });
    batch.set(
      doc(db, entryPath(A, ORDER, entry)),
      logEntry({
        from: 'arrived',
        to: 'delivered',
        byUid: 'driver-a',
        byRole: 'driver',
        driverUid: 'driver-a',
      }),
    );
    batch.update(doc(db, shiftPath(A, SHIFT)), {
      soldLoad: { p00: 2 },
      lastDeliveredOrderId: ORDER,
      updatedAt: serverTimestamp(),
    });
    await assertFails(batch.commit());
    await assertSucceeds(deliver(db, { id: ORDER, payment: CASH }));
  });

  it.each([
    ['a number type', 900000009],
    ['a list', [SEEDED_YAPE_PLIN_PHONE]],
    ['the +51 prefix', `+51${SEEDED_YAPE_PLIN_PHONE}`],
    ['a leading space', ` ${SEEDED_YAPE_PLIN_PHONE}`],
    ['ten digits', `${SEEDED_YAPE_PLIN_PHONE}1`],
    ['a map', { phone: SEEDED_YAPE_PLIN_PHONE }],
  ])('a stored number with %s does not open Yape or Plin', async (_case, value) => {
    await setProfile(A, { yapePlinPhone: value });
    await assertFails(deliver(as('driver-a'), { id: ORDER, payment: YAPE }));
    await assertFails(deliver(as('driver-a'), { id: ORDER, payment: PLIN }));
    await assertSucceeds(deliver(as('driver-a'), { id: ORDER, payment: CASH }));
  });

  it.each([
    ['an upper-case method', { method: 'Yape', amountCents: TOTAL }],
    ['an unknown method', { method: 'tunki', amountCents: TOTAL }],
    ['a phone inside the payment', { ...YAPE, phone: '900000077' }],
    ['the number to pay to inside the payment', { ...YAPE, yapePlinPhone: '900000077' }],
    ['an amount below the total', { method: 'yape', amountCents: TOTAL - 1 }],
    ['the amount as text', { method: 'yape', amountCents: String(TOTAL) }],
    ['change in Yape', { ...YAPE, paidWithCents: TOTAL, changeCents: 0 }],
  ])('refuses a Yape payment with %s', async (_case, payment) => {
    await assertFails(deliver(as('driver-a'), { id: ORDER, payment }));
    await assertSucceeds(deliver(as('driver-a'), { id: ORDER, payment: YAPE }));
  });

  it('a refused Yape is retried in cash, and then the method cannot be switched', async () => {
    await setProfile(A, { yapePlinPhone: null });
    await assertFails(deliver(as('driver-a'), { id: ORDER, payment: YAPE }));
    await assertSucceeds(deliver(as('driver-a'), { id: ORDER, payment: CASH }));
    await setProfile(A, { yapePlinPhone: SEEDED_YAPE_PLIN_PHONE });
    // Delivered: nobody rewrites the payment, not the driver nor the office.
    for (const uid of ['driver-a', 'dispatcher-a', 'owner-a']) {
      await assertFails(
        updateDoc(doc(as(uid), orderPath(A, ORDER)), {
          payment: YAPE,
          updatedAt: serverTimestamp(),
        }),
      );
    }
  });

  it('the office cannot deliver, in Yape or in cash', async () => {
    for (const uid of ['owner-a', 'dispatcher-a']) {
      for (const payment of [YAPE, CASH]) {
        await assertFails(deliver(as(uid), { id: ORDER, uid, driverUid: 'driver-a', payment }));
      }
    }
    await assertSucceeds(deliver(as('driver-a'), { id: ORDER, payment: YAPE }));
  });

  // By design (owner trusted with its own number): a number the owner just changed returns the
  // profile to review, but the delivery only reads the number, not the approval. Documented so a
  // change of that decision breaks here first.
  it('a number changed by the owner is taken before the platform reviews it', async () => {
    await setProfile(A, { yapePlinPhone: null });
    await assertSucceeds(editIdentity(as('owner-a'), A, { yapePlinPhone: '900000077' }));
    await assertSucceeds(deliver(as('driver-a'), { id: ORDER, payment: YAPE }));
  });
});

describe('Yape/Plin: orders created with a payment', () => {
  it('a customer cannot create an order already paid, pending or delivered', async () => {
    const customer = as('customer');
    await assertFails(
      placeOrder(customer, {
        id: orderId('paid1'),
        order: newOrder('customer', { payment: YAPE }),
      }),
    );
    await assertFails(
      placeOrder(customer, {
        id: orderId('paid2'),
        order: newOrder('customer', {
          status: 'delivered',
          deliveredAt: serverTimestamp(),
          payment: YAPE,
        }),
      }),
    );
    await assertSucceeds(
      placeOrder(customer, { id: orderId('paid3'), order: newOrder('customer') }),
    );
  });

  it('the office cannot create a phone order already paid', async () => {
    for (const uid of ['owner-a', 'dispatcher-a']) {
      await assertFails(
        placeOrder(as(uid), {
          id: orderId(`ph${uid.slice(0, 3)}`),
          order: phoneOrder(uid, { payment: CASH }),
          byRole: uid === 'owner-a' ? 'owner' : 'dispatcher',
        }),
      );
    }
    await assertSucceeds(
      placeOrder(as('dispatcher-a'), {
        id: orderId('phOk'),
        order: phoneOrder('dispatcher-a'),
        byRole: 'dispatcher',
      }),
    );
  });
});

describe('Yape/Plin: read-only distributors', () => {
  it.each([
    ['suspended', WORLD.suspended.d, 'driver-suspended', { status: 'active' }],
    ['with the trial over', WORLD.expired.d, 'driver-expired', { status: 'active' }],
  ])('a driver of a distributor %s delivers nothing', async (_case, d, driver, reopen) => {
    const shift = shiftOf(driver);
    await seedShiftOf(env, driver, {}, d);
    const id = orderId(`ro${driver.slice(7, 12)}`);
    await seedOrder(env, id, storedOrder('arrived', { driverUid: driver, shiftId: shift }), d);
    for (const payment of [YAPE, CASH]) {
      await assertFails(deliver(as(driver), { d, id, uid: driver, shift, payment }));
    }
    await setControl(d, reopen);
    await assertSucceeds(deliver(as(driver), { d, id, uid: driver, shift, payment: YAPE }));
  });

  it('a driver of B delivers nothing of A, with the number of either', async () => {
    const id = orderId('ypB');
    await seedOrder(env, id, storedOrder('arrived'));
    await seedShiftOf(env, 'driver-b', {}, B);
    await assertFails(
      deliver(as('driver-b'), { id, uid: 'driver-b', driverUid: 'driver-a', payment: YAPE }),
    );
    await assertFails(
      deliver(as('driver-b'), {
        id,
        uid: 'driver-b',
        driverUid: 'driver-a',
        shift: shiftOf('driver-b'),
        payment: YAPE,
      }),
    );
  });
});

// ------------------------------------------------------------------ signed pause and resume ----
/** A pause or resume of `id` in A by `uid`, with the signature and any extra field. */
function toggle(
  db: Db,
  to: 'paused' | 'approved',
  sign: Record<string, unknown>,
  id = SHIFT,
): Promise<void> {
  return updateDoc(doc(db, shiftPath(A, id)), {
    status: to,
    updatedAt: serverTimestamp(),
    ...sign,
  });
}

const pausedBy = (uid: string) => ({ pausedBy: uid, pausedAt: serverTimestamp() });
const resumedBy = (uid: string) => ({ resumedBy: uid, resumedAt: serverTimestamp() });

describe('signed pause: the signature is the caller, now', () => {
  it.each(['driver-a', 'dispatcher-a', 'owner-a'])(
    '%s cannot sign a pause in the name of another',
    async (uid) => {
      const other = uid === 'driver-a' ? 'dispatcher-a' : 'driver-a';
      await assertFails(toggle(as(uid), 'paused', pausedBy(other)));
      await assertFails(toggle(as(uid), 'paused', { pausedBy: null, pausedAt: serverTimestamp() }));
      await assertFails(toggle(as(uid), 'paused', { pausedBy: uid, pausedAt: OLD }));
      await assertFails(toggle(as(uid), 'paused', { pausedBy: uid, pausedAt: secondsAhead(3600) }));
      await assertFails(toggle(as(uid), 'paused', { pausedBy: uid }));
      await assertFails(toggle(as(uid), 'paused', { pausedAt: serverTimestamp() }));
      await assertFails(toggle(as(uid), 'paused', {}));
      await assertSucceeds(toggle(as(uid), 'paused', pausedBy(uid)));
    },
  );

  it.each(['driver-a', 'dispatcher-a', 'owner-a'])(
    '%s cannot sign a resume in the name of another',
    async (uid) => {
      await seedShiftOf(env, 'driver-a', {
        status: 'paused',
        pausedBy: 'driver-a',
        pausedAt: OLD,
      });
      const other = uid === 'driver-a' ? 'owner-a' : 'driver-a';
      await assertFails(toggle(as(uid), 'approved', resumedBy(other)));
      await assertFails(toggle(as(uid), 'approved', { resumedBy: uid, resumedAt: OLD }));
      await assertFails(
        toggle(as(uid), 'approved', { resumedBy: uid, resumedAt: secondsAhead(3600) }),
      );
      await assertFails(toggle(as(uid), 'approved', {}));
      await assertSucceeds(toggle(as(uid), 'approved', resumedBy(uid)));
    },
  );

  it('the pause takes no resume signature, and the resume no pause signature', async () => {
    await assertFails(
      toggle(as('driver-a'), 'paused', { ...pausedBy('driver-a'), ...resumedBy('driver-a') }),
    );
    await assertFails(toggle(as('driver-a'), 'paused', resumedBy('driver-a')));
    await seedShiftOf(env, 'driver-a', { status: 'paused', pausedBy: 'driver-a', pausedAt: OLD });
    await assertFails(
      toggle(as('driver-a'), 'approved', { ...resumedBy('driver-a'), ...pausedBy('driver-a') }),
    );
    await assertFails(toggle(as('driver-a'), 'approved', pausedBy('driver-a')));
  });

  it('nobody deletes or rewrites a signature on the next toggle', async () => {
    await seedShiftOf(env, 'driver-a', {
      status: 'paused',
      pausedBy: 'dispatcher-a',
      pausedAt: OLD,
      resumedBy: 'driver-a',
      resumedAt: OLD,
    });
    // Resuming cannot erase who paused, nor fake who paused.
    await assertFails(
      toggle(as('driver-a'), 'approved', { ...resumedBy('driver-a'), pausedBy: deleteField() }),
    );
    await assertFails(
      toggle(as('driver-a'), 'approved', { ...resumedBy('driver-a'), pausedAt: deleteField() }),
    );
    await assertFails(
      toggle(as('driver-a'), 'approved', { ...resumedBy('driver-a'), pausedBy: 'driver-a' }),
    );
    await seedShiftOf(env, 'driver-a', {
      status: 'approved',
      pausedBy: 'dispatcher-a',
      pausedAt: OLD,
      resumedBy: 'driver-a',
      resumedAt: OLD,
    });
    // Pausing cannot erase who resumed.
    await assertFails(
      toggle(as('dispatcher-a'), 'paused', {
        ...pausedBy('dispatcher-a'),
        resumedBy: deleteField(),
      }),
    );
    await assertFails(
      toggle(as('dispatcher-a'), 'paused', {
        ...pausedBy('dispatcher-a'),
        resumedAt: secondsAgo(100),
      }),
    );
    await assertSucceeds(toggle(as('dispatcher-a'), 'paused', pausedBy('dispatcher-a')));
  });

  it('a signature without a change of status is refused, in either state', async () => {
    await assertFails(
      updateDoc(doc(as('driver-a'), shiftPath(A, SHIFT)), {
        ...pausedBy('driver-a'),
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(as('driver-a'), shiftPath(A, SHIFT)), {
        ...resumedBy('driver-a'),
        updatedAt: serverTimestamp(),
      }),
    );
    await seedShiftOf(env, 'driver-a', {
      status: 'paused',
      pausedBy: 'dispatcher-a',
      pausedAt: OLD,
    });
    // Re-signing the standing pause in its own name (to hide who paused it).
    await assertFails(
      updateDoc(doc(as('driver-a'), shiftPath(A, SHIFT)), {
        status: 'paused',
        ...pausedBy('driver-a'),
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('pause and resume in one request leave no trace: refused', async () => {
    const db = as('driver-a');
    const batch = writeBatch(db);
    batch.update(doc(db, shiftPath(A, SHIFT)), {
      status: 'paused',
      ...pausedBy('driver-a'),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, shiftPath(A, SHIFT)), {
      status: 'approved',
      ...resumedBy('driver-a'),
      updatedAt: serverTimestamp(),
    });
    await assertFails(batch.commit());
  });

  it('the 10 s pace holds with a valid signature', async () => {
    await seedShiftOf(env, 'driver-a', { updatedAt: secondsAgo(3) });
    await assertFails(toggle(as('driver-a'), 'paused', pausedBy('driver-a')));
    await seedShiftOf(env, 'driver-a', { updatedAt: secondsAgo(15) });
    await assertSucceeds(toggle(as('driver-a'), 'paused', pausedBy('driver-a')));
    // Right after the pause, the office cannot resume it, signature or not.
    await assertFails(toggle(as('owner-a'), 'approved', resumedBy('owner-a')));
  });
});

describe('signed pause: who', () => {
  it.each([
    ['another driver of A', OTHER_DRIVER],
    ['its own driver switched off', INACTIVE_DRIVER],
    ['the owner of B', 'owner-b'],
    ['the dispatcher of B', 'dispatcher-b'],
    ['a driver of B', 'driver-b'],
    ['a customer', 'customer'],
  ])('%s cannot pause or resume a shift of A', async (_case, uid) => {
    const id = uid === INACTIVE_DRIVER ? shiftOf(INACTIVE_DRIVER) : SHIFT;
    await assertFails(toggle(as(uid), 'paused', pausedBy(uid), id));
    await seedShiftOf(env, uid === INACTIVE_DRIVER ? INACTIVE_DRIVER : 'driver-a', {
      status: 'paused',
      pausedBy: 'owner-a',
      pausedAt: OLD,
    });
    await assertFails(toggle(as(uid), 'approved', resumedBy(uid), id));
  });

  it('a session that did not come in through Google cannot sign', async () => {
    for (const provider of ['password', 'anonymous', 'custom']) {
      await assertFails(
        toggle(verifiedThrough(env, 'driver-a', provider), 'paused', pausedBy('driver-a')),
      );
    }
    await assertSucceeds(toggle(as('driver-a'), 'paused', pausedBy('driver-a')));
  });

  it('nobody signs in a suspended distributor or one whose trial ran out', async () => {
    for (const [d, driver, owner] of [
      [WORLD.suspended.d, 'driver-suspended', 'owner-suspended'],
      [WORLD.expired.d, 'driver-expired', 'owner-expired'],
    ] as const) {
      await seedShiftOf(env, driver, {}, d);
      for (const uid of [driver, owner]) {
        await assertFails(
          updateDoc(doc(as(uid), shiftPath(d, shiftOf(driver))), {
            status: 'paused',
            ...pausedBy(uid),
            updatedAt: serverTimestamp(),
          }),
        );
      }
    }
  });
});

describe('signed pause: the signature fields elsewhere', () => {
  it('a shift is not opened with a signature', async () => {
    await seedShiftOf(env, 'driver-a', { status: 'closed' });
    for (const extra of [
      pausedBy('driver-a'),
      resumedBy('driver-a'),
      { pausedBy: null, pausedAt: null },
    ]) {
      await assertFails(
        openShift(as('driver-a'), { id: shiftId('Signed'), shift: newShift('driver-a', extra) }),
      );
    }
    await assertSucceeds(openShift(as('driver-a'), { id: shiftId('Signed') }));
  });

  it('the approval does not carry a signature', async () => {
    const waiting = shiftId('Waiting');
    await seedShift(
      env,
      waiting,
      storedShift(OTHER_DRIVER, {
        status: 'requested',
        approvedLoad: null,
        decidedBy: null,
        decidedAt: null,
      }),
    );
    await assertFails(approveShift(as('owner-a'), { id: waiting, shift: pausedBy('owner-a') }));
    await assertFails(approveShift(as('owner-a'), { id: waiting, shift: resumedBy('owner-a') }));
    await assertSucceeds(approveShift(as('owner-a'), { id: waiting }));
  });

  it('taking an order does not carry a signature', async () => {
    const pending = orderId('sigTake');
    await seedOrder(env, pending, storedOrder('pending'));
    const take = (extra: Record<string, unknown>) =>
      moveOrder(as('driver-a'), {
        id: pending,
        patch: {
          status: 'assigned',
          driverUid: 'driver-a',
          shiftId: SHIFT,
          assignedAt: serverTimestamp(),
        },
        entry: logEntry({
          from: 'pending',
          to: 'assigned',
          byUid: 'driver-a',
          byRole: 'driver',
          driverUid: 'driver-a',
        }),
        shift: SHIFT,
        shiftPatch: extra,
      });
    await assertFails(take(pausedBy('driver-a')));
    await assertFails(take({ resumedBy: 'driver-a', resumedAt: OLD }));
    await assertSucceeds(take({}));
  });

  it('counting a delivery does not carry or erase a signature', async () => {
    const id = orderId('sigCount');
    await seedOrder(env, id, storedOrder('arrived'));
    await seedShiftOf(env, 'driver-a', {
      status: 'paused',
      pausedBy: 'dispatcher-a',
      pausedAt: OLD,
    });
    const count = (patch: Record<string, unknown>) =>
      moveOrder(as('driver-a'), {
        id,
        patch: { status: 'delivered', deliveredAt: serverTimestamp(), payment: YAPE },
        entry: logEntry({
          from: 'arrived',
          to: 'delivered',
          byUid: 'driver-a',
          byRole: 'driver',
          driverUid: 'driver-a',
        }),
        count: { patch },
      });
    await assertFails(count({ pausedBy: deleteField() }));
    await assertFails(count({ pausedBy: 'driver-a' }));
    await assertFails(count(resumedBy('driver-a')));
    // The paused driver still delivers the order in hand, without touching the signature.
    await assertSucceeds(count({}));
  });

  it('bringing it back does not carry or erase a signature', async () => {
    await seedShiftOf(env, 'driver-a', {
      status: 'paused',
      pausedBy: 'owner-a',
      pausedAt: OLD,
    });
    const back = (extra: Record<string, unknown>) =>
      updateDoc(doc(as('driver-a'), shiftPath(A, SHIFT)), {
        status: 'closing',
        endOdometerKm: 1250,
        endedBy: 'driver-a',
        endedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        ...extra,
      });
    await assertFails(back({ pausedBy: deleteField() }));
    await assertFails(back({ pausedAt: deleteField() }));
    await assertFails(back(resumedBy('driver-a')));
    await assertSucceeds(back({}));
  });
});

// ------------------------------------------------------- settlement and stock, the regression ----
const MINE = shiftId('SettleOnce');

/** The owner settles MINE (1 of p00 out on the motorcycle, nothing sold, 1 back). */
function settleMine(db: Db, shiftExtra: Record<string, unknown> = {}): Promise<void> {
  const batch = writeBatch(db);
  batch.set(doc(db, settlementPath(A, MINE)), {
    driverUid: 'driver-a',
    lines: {
      p00: {
        returnedFull: 1,
        expectedFull: 1,
        fullMismatch: 0,
        emptiesReceived: 0,
        expectedEmpties: 0,
        emptiesMismatch: 0,
      },
    },
    cashReceivedCents: 0,
    expectedCashCents: 0,
    cashMismatchCents: 0,
    note: null,
    declaredStartOdometerKm: 1200,
    startOdometerKm: 1200,
    declaredEndOdometerKm: 1250,
    endOdometerKm: 1250,
    settledBy: 'owner-a',
    settledAt: serverTimestamp(),
  });
  batch.update(doc(db, shiftPath(A, MINE)), {
    status: 'closed',
    updatedAt: serverTimestamp(),
    ...shiftExtra,
  });
  batch.set(doc(db, odometerPath(A, 'v00')), {
    km: 1250,
    shiftId: MINE,
    updatedAt: serverTimestamp(),
  });
  const movementId = returnIdOf(MINE, 'p00');
  batch.set(doc(db, plantStockPath(A, 'p00')), {
    full: 41,
    empty: 12,
    lastMovementId: movementId,
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, movementPath(A, movementId)), {
    kind: 'shiftReturn',
    productId: 'p00',
    reason: 'settlement',
    note: null,
    shiftId: MINE,
    fullDelta: 1,
    emptyDelta: 0,
    fullAfter: 41,
    emptyAfter: 12,
    authorUid: 'owner-a',
    authorName: MEMBER_NAME,
    createdAt: serverTimestamp(),
  });
  return batch.commit();
}

describe('regression of the invariants of phase 5 touched on 2026-12-16', () => {
  beforeEach(async () => {
    await seedShift(
      env,
      MINE,
      storedShift('driver-a', {
        status: 'closing',
        vehicle: MOTO_COPY,
        helper: null,
        declaredLoad: { p00: 1 },
        approvedLoad: { p00: 1 },
        pausedBy: 'driver-a',
        pausedAt: OLD,
        endOdometerKm: 1250,
        endedBy: 'driver-a',
        endedAt: OLD,
      }),
    );
  });

  it('the settlement neither carries nor erases a pause signature', async () => {
    await assertFails(settleMine(as('owner-a'), { pausedBy: deleteField() }));
    await assertFails(settleMine(as('owner-a'), resumedBy('owner-a')));
    await assertSucceeds(settleMine(as('owner-a')));
  });

  it('a settlement is created once and never rewritten or deleted; the stock comes back once', async () => {
    await assertSucceeds(settleMine(as('owner-a')));
    await assertFails(settleMine(as('owner-a')));
    const owner = as('owner-a');
    await assertFails(
      updateDoc(doc(owner, settlementPath(A, MINE)), { cashReceivedCents: 1, note: 'Otra' }),
    );
    await assertFails(deleteDoc(doc(owner, settlementPath(A, MINE))));
    await assertFails(
      setDoc(doc(owner, settlementPath(A, MINE)), { driverUid: 'driver-a', lines: {} }),
    );
    // The return movement cannot be written again, nor named by the stock again.
    await assertFails(
      setDoc(doc(owner, movementPath(A, returnIdOf(MINE, 'p00'))), {
        kind: 'shiftReturn',
        productId: 'p00',
        reason: 'settlement',
        note: null,
        shiftId: MINE,
        fullDelta: 1,
        emptyDelta: 0,
        fullAfter: 42,
        emptyAfter: 12,
        authorUid: 'owner-a',
        authorName: MEMBER_NAME,
        createdAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(owner, plantStockPath(A, 'p00')), {
        full: 42,
        empty: 12,
        lastMovementId: returnIdOf(MINE, 'p00'),
        updatedAt: serverTimestamp(),
      }),
    );
    // Nor reopened: closed is final.
    await assertFails(
      updateDoc(doc(owner, shiftPath(A, MINE)), {
        status: 'closing',
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('delivered needs 30 s since arriving, by the server clock', async () => {
    const early = orderId('early');
    await seedOrder(env, early, storedOrder('arrived', { arrivedAt: secondsAgo(20) }));
    await assertFails(deliver(as('driver-a'), { id: early, payment: CASH }));
    const late = orderId('late');
    await seedOrder(env, late, storedOrder('arrived', { arrivedAt: secondsAgo(40) }));
    await assertSucceeds(deliver(as('driver-a'), { id: late, payment: CASH }));
  });

  it('an arrival stamped in the future does not shorten anything', async () => {
    const future = orderId('future');
    await seedOrder(env, future, storedOrder('arrived', { arrivedAt: secondsAhead(60) }));
    await assertFails(deliver(as('driver-a'), { id: future, payment: CASH }));
  });

  it('a settlement is not created without closing its shift', async () => {
    const owner = as('owner-a');
    await assertFails(
      setDoc(doc(owner, settlementPath(A, SHIFT)), {
        driverUid: 'driver-a',
        lines: {},
        cashReceivedCents: 0,
        expectedCashCents: 0,
        cashMismatchCents: 0,
        note: null,
        declaredStartOdometerKm: 1200,
        startOdometerKm: 1200,
        declaredEndOdometerKm: 1250,
        endOdometerKm: 1250,
        settledBy: 'owner-a',
        settledAt: serverTimestamp(),
      }),
    );
  });
});
