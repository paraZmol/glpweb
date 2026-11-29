// PLAN 4.3 — the changes of status of an order, exactly as the domain table says (glp-domain §1
// and §6.2): every pair of statuses for every actor, generated from ORDER_TRANSITIONS and judged
// by transitionRefusal; then the log entry that goes with each change, the guards (reason, note,
// payment, driver), the frozen fields, the rating and the read-only distributor.
import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  MAX_CASH_OVERPAY_CENTS,
  ORDER_NOTE_MAX_LENGTH,
  RATING_MAX,
} from '../../src/domain/orders/constants';
import { type DriverReadiness, transitionRefusal } from '../../src/domain/orders/guards';
import { CANCEL_REASONS, type CancellationRequest } from '../../src/domain/orders/reasons';
import type { Payment } from '../../src/domain/orders/payment';
import { ORDER_STATUSES, type OrderStatus, STATUS_TIMESTAMP } from '../../src/domain/orders/status';
import type { OrderActor } from '../../src/domain/orders/transitions';
import { line as domainLine } from '../../src/domain/orders/test-fixtures';
import {
  createEnv,
  CUSTOMER_UID,
  type Db,
  seedProfile,
  seedWorld,
  verified,
  WORLD,
} from './helpers';
import {
  entryId,
  entryPath,
  INACTIVE_DRIVER,
  logEntry,
  type Move,
  moveOrder,
  orderId,
  orderPath,
  OTHER_DRIVER,
  seedCatalog,
  seedDrivers,
  seedOrder,
  seedShiftOf,
  shiftOf,
  storedOrder,
} from './order-helpers';

let env: RulesTestEnvironment;
const A = WORLD.a.d;
const TOTAL = 10400;
const NOTE = 'Cambio de ruta';
/** The longest note, with letters of more than one byte. */
const LONGEST_NOTE = 'Ñ'.repeat(ORDER_NOTE_MAX_LENGTH);
const READY: DriverReadiness = {
  shiftId: shiftOf('driver-a'),
  shiftApproved: true,
  hasOrderWithDriver: false,
  fullByProduct: { p00: 99 },
};

beforeAll(async () => {
  env = await createEnv('order-transitions');
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await seedWorld(env);
  await seedProfile(env, 'customer-2');
  await seedCatalog(env, A);
  await seedDrivers(env);
});

const ACTORS: OrderActor[] = [
  { uid: CUSTOMER_UID, role: 'customer' },
  { uid: 'owner-a', role: 'owner' },
  { uid: 'dispatcher-a', role: 'dispatcher' },
  // The driver carrying the order (when it has one) and another driver.
  { uid: 'driver-a', role: 'driver' },
  { uid: OTHER_DRIVER, role: 'driver' },
];

interface Attempt {
  patch: Record<string, unknown>;
  entry: Record<string, unknown>;
  /** The shift of the driver who gets the order, which names it in the same batch. */
  shift?: string;
  /** What the domain says of it. */
  allowed: boolean;
}

/** The most plausible write of `from → to` by `actor`, and whether the domain allows it. */
function attemptOf(from: OrderStatus, to: OrderStatus, actor: OrderActor): Attempt {
  const before = storedOrder(from);
  const driverBefore = before.driverUid as string | null;
  const reassigns = from === 'assigned' && to === 'assigned';
  const takesOff = from === 'assigned' && to === 'pending';
  const assignee = actor.role === 'driver' ? actor.uid : reassigns ? OTHER_DRIVER : 'driver-a';
  const cancellation: CancellationRequest = {
    reason: actor.role === 'customer' ? 'customerRequest' : 'noEmptyCylinder',
    note: null,
  };
  const payment: Payment = { method: 'yape', amountCents: TOTAL };
  const patch: Record<string, unknown> = { status: to };
  if (to === 'pending') Object.assign(patch, { driverUid: null, shiftId: null, assignedAt: null });
  else patch[STATUS_TIMESTAMP[to]] = serverTimestamp();
  if (to === 'assigned') Object.assign(patch, { driverUid: assignee, shiftId: shiftOf(assignee) });
  if (to === 'delivered') patch.payment = payment;
  if (to === 'cancelled') patch.cancellation = { reason: cancellation.reason };
  const note = takesOff || reassigns ? NOTE : null;
  const entry = logEntry({
    from,
    to,
    byUid: actor.uid,
    byRole: actor.role,
    driverUid: 'driverUid' in patch ? patch.driverUid : driverBefore,
    previousDriverUid: takesOff || reassigns ? driverBefore : null,
    reason: to === 'cancelled' ? cancellation.reason : null,
    note,
  });
  const refusal = transitionRefusal({
    order: {
      status: from,
      customerUid: CUSTOMER_UID,
      driverUid: driverBefore,
      totalCents: TOTAL,
      lines: [domainLine({ quantity: 2 })],
    },
    to,
    actor,
    writable: true,
    ...(to === 'assigned' ? { assignee: { uid: assignee, readiness: READY } } : {}),
    ...(note ? { note } : {}),
    cancellation,
    payment,
  });
  const shift = to === 'assigned' ? { shift: shiftOf(assignee) } : {};
  return { patch, entry, ...shift, allowed: refusal === null };
}

const cases = ORDER_STATUSES.flatMap((from) =>
  ORDER_STATUSES.flatMap((to) =>
    ACTORS.map((actor) => ({ from, to, actor, ...attemptOf(from, to, actor) })),
  ),
);

describe('every pair of statuses, by every actor (generated from the domain table)', () => {
  it('covers the allowed changes of the table', () => {
    const allowed = cases.filter((c) => c.allowed).map((c) => `${c.from}>${c.to}:${c.actor.uid}`);
    expect(allowed).toEqual([
      'pending>assigned:owner-a',
      'pending>assigned:dispatcher-a',
      'pending>assigned:driver-a',
      'pending>assigned:driver-a2',
      'pending>cancelled:customer',
      'pending>cancelled:owner-a',
      'pending>cancelled:dispatcher-a',
      'assigned>pending:owner-a',
      'assigned>pending:dispatcher-a',
      'assigned>assigned:owner-a',
      'assigned>assigned:dispatcher-a',
      'assigned>onTheWay:driver-a',
      'assigned>cancelled:owner-a',
      'assigned>cancelled:dispatcher-a',
      'onTheWay>arrived:driver-a',
      'onTheWay>cancelled:owner-a',
      'onTheWay>cancelled:dispatcher-a',
      'arrived>delivered:driver-a',
      'arrived>cancelled:owner-a',
      'arrived>cancelled:dispatcher-a',
    ]);
  });

  it.each(cases)(
    '$from → $to by $actor.uid: allowed $allowed',
    async ({ from, actor, patch, entry, shift, allowed }) => {
      const id = orderId('matrix');
      await seedOrder(env, id, storedOrder(from));
      const write = moveOrder(verified(env, actor.uid), { id, patch, entry, shift });
      await (allowed ? assertSucceeds(write) : assertFails(write));
    },
  );
});

let tries = 0;

/** Seeds an order in `from` and tries `change` on the most plausible write of `from → to`. */
async function tryMove(
  actor: OrderActor,
  from: OrderStatus,
  to: OrderStatus,
  change: {
    patch?: Record<string, unknown>;
    entry?: Record<string, unknown> | null;
    order?: Record<string, unknown>;
    move?: Partial<Move>;
  } = {},
): Promise<void> {
  tries += 1;
  const id = orderId(`try${tries}`);
  await seedOrder(env, id, storedOrder(from, change.order ?? {}));
  const attempt = attemptOf(from, to, actor);
  const entry = change.entry === null ? null : { ...attempt.entry, ...change.entry };
  return moveOrder(verified(env, actor.uid), {
    id,
    patch: { ...attempt.patch, ...change.patch },
    entry,
    shift: attempt.shift,
    ...change.move,
  });
}

const OWNER: OrderActor = { uid: 'owner-a', role: 'owner' };
const DISPATCHER: OrderActor = { uid: 'dispatcher-a', role: 'dispatcher' };
const DRIVER: OrderActor = { uid: 'driver-a', role: 'driver' };
const CUSTOMER: OrderActor = { uid: CUSTOMER_UID, role: 'customer' };

describe('the log entry tells the truth about the change', () => {
  it('passes as written by the domain', async () => {
    await assertSucceeds(tryMove(DRIVER, 'assigned', 'onTheWay'));
  });

  it.each([
    ['another origin status', { from: 'pending' }],
    ['another destination', { to: 'arrived' }],
    ['another role than the one held', { byRole: 'owner' }],
    ['the customer role for a member of the staff', { byRole: 'customer' }],
    ['another author', { byUid: 'owner-a' }],
    ['another driver', { driverUid: OTHER_DRIVER }],
    ['a driver it did not lose', { previousDriverUid: 'driver-a' }],
    ['a note where none goes', { note: NOTE }],
    ['a reason where none goes', { reason: 'duplicate' }],
    ['an old time', { at: new Date('2026-01-01T00:00:00Z') }],
    ['an extra field', { extra: true }],
  ])('refuses an entry with %s', async (_case, change) => {
    await assertFails(tryMove(DRIVER, 'assigned', 'onTheWay', { entry: change }));
  });

  it('refuses a change without its entry, or naming an old one', async () => {
    await assertFails(tryMove(DRIVER, 'assigned', 'onTheWay', { entry: null }));
    await assertFails(
      tryMove(DRIVER, 'assigned', 'onTheWay', {
        entry: null,
        patch: { lastEntryId: entryId('seeded') },
        move: { keepEntryId: true },
      }),
    );
  });

  it('refuses a second entry the order does not name', async () => {
    const id = orderId('two');
    await seedOrder(env, id, storedOrder('assigned'));
    const db = verified(env, 'driver-a');
    const { patch, entry } = attemptOf('assigned', 'onTheWay', DRIVER);
    const named = entryId('named');
    const batch = writeBatch(db);
    batch.update(doc(db, orderPath(A, id)), {
      ...patch,
      updatedAt: serverTimestamp(),
      lastEntryId: named,
    });
    batch.set(doc(db, entryPath(A, id, named)), entry);
    batch.set(doc(db, entryPath(A, id, entryId('extra'))), entry);
    await assertFails(batch.commit());
  });

  it('refuses an entry without the change it records', async () => {
    const id = orderId('alone');
    await seedOrder(env, id, storedOrder('assigned'));
    const entry = attemptOf('assigned', 'onTheWay', DRIVER).entry;
    await assertFails(
      setDoc(doc(verified(env, 'driver-a'), entryPath(A, id, entryId('x'))), entry),
    );
  });

  it('records who it took the driver from, and the note, when the office moves the driver', async () => {
    await assertSucceeds(tryMove(OWNER, 'assigned', 'pending'));
    await assertFails(
      tryMove(OWNER, 'assigned', 'pending', { entry: { previousDriverUid: null } }),
    );
    await assertFails(
      tryMove(OWNER, 'assigned', 'assigned', { entry: { previousDriverUid: null } }),
    );
  });

  it.each([
    ['no note', null],
    ['a blank note', ' '],
    ['an empty note', ''],
    [`a note over ${ORDER_NOTE_MAX_LENGTH}`, 'a'.repeat(ORDER_NOTE_MAX_LENGTH + 1)],
    ['a number', 7],
  ])('refuses taking the driver off or reassigning with %s', async (_case, note) => {
    await assertFails(tryMove(DISPATCHER, 'assigned', 'pending', { entry: { note } }));
    await assertFails(tryMove(DISPATCHER, 'assigned', 'assigned', { entry: { note } }));
  });

  // With the longest cancellation (below), the most the rule of a change evaluates: they guard
  // its limit of 1 000 expressions (PLAN §11).
  // One reassignment per test: the first one keeps the other driver busy.
  it.each([
    ['the owner taking the driver off', OWNER, 'pending'],
    ['the dispatcher taking the driver off', DISPATCHER, 'pending'],
    ['the owner reassigning', OWNER, 'assigned'],
    ['the dispatcher reassigning', DISPATCHER, 'assigned'],
  ] as const)(
    `takes a note of ${ORDER_NOTE_MAX_LENGTH} characters: %s`,
    async (_case, actor, to) => {
      await assertSucceeds(tryMove(actor, 'assigned', to, { entry: { note: LONGEST_NOTE } }));
    },
  );

  it.each([
    ['accepting', DRIVER, 'pending', 'assigned'],
    ['assigning', OWNER, 'pending', 'assigned'],
    ['going on the way', DRIVER, 'assigned', 'onTheWay'],
    ['arriving', DRIVER, 'onTheWay', 'arrived'],
    ['delivering', DRIVER, 'arrived', 'delivered'],
  ] as const)('refuses a note when %s', async (_case, actor, from, to) => {
    await assertSucceeds(tryMove(actor, from, to));
    // Again from a free driver: the accepted order above keeps driver-a busy.
    await seedShiftOf(env, 'driver-a');
    await assertFails(tryMove(actor, from, to, { entry: { note: NOTE } }));
  });

  it('nobody updates or deletes an entry', async () => {
    const id = orderId('kept');
    await seedOrder(env, id, storedOrder('pending'));
    const path = entryPath(A, id, entryId('seeded'));
    await assertFails(updateDoc(doc(verified(env, 'owner-a'), path), { note: 'x' }));
    await assertFails(deleteDoc(doc(verified(env, 'owner-a'), path)));
  });
});

describe('every change stamps its own time', () => {
  const OLD = new Date('2026-01-01T00:00:00Z');

  it.each([
    ['assigned', 'onTheWay', { onTheWayAt: OLD }],
    ['onTheWay', 'arrived', { arrivedAt: OLD }],
    ['arrived', 'delivered', { deliveredAt: OLD }],
  ] as const)('refuses %s → %s with an old time', async (from, to, patch) => {
    await assertFails(tryMove(DRIVER, from, to, { patch }));
  });

  it('refuses a cancellation with an old time, and a change that does not move updatedAt', async () => {
    await assertFails(tryMove(OWNER, 'pending', 'cancelled', { patch: { cancelledAt: OLD } }));
    await assertFails(tryMove(DRIVER, 'assigned', 'onTheWay', { patch: { updatedAt: OLD } }));
  });

  it('refuses an entry whose id is not an automatic one', async () => {
    await assertFails(
      tryMove(DRIVER, 'assigned', 'onTheWay', { move: { entryLabel: 'my-entry' } }),
    );
  });
});

describe('assigning and reassigning (owner or dispatcher)', () => {
  // Each target has an approved shift of its own (a dispatcher's and B's are seeded with the
  // rules off): only the member check can refuse them.
  it.each([
    ['the driver it already has', 'driver-a'],
    ['a dispatcher', 'dispatcher-a'],
    ['a driver switched off', INACTIVE_DRIVER],
    ['a driver of another distributor', 'driver-b'],
    ['nobody', null],
  ])('refuses giving the order to %s', async (_case, driverUid) => {
    const shift = driverUid ? shiftOf(driverUid) : undefined;
    if (driverUid === 'driver-b') await seedShiftOf(env, 'driver-b');
    await assertFails(
      tryMove(OWNER, 'assigned', 'assigned', {
        patch: { driverUid, shiftId: shift ?? null },
        entry: { driverUid },
        move: { shift },
      }),
    );
  });

  it('refuses an assignment that keeps an old time', async () => {
    const assignedAt = new Date('2026-01-01T00:00:00Z');
    await assertFails(tryMove(OWNER, 'pending', 'assigned', { patch: { assignedAt } }));
  });

  it('refuses taking the driver off and keeping it, or keeping its time', async () => {
    await assertFails(
      tryMove(OWNER, 'assigned', 'pending', {
        patch: { driverUid: 'driver-a' },
        entry: { driverUid: 'driver-a' },
      }),
    );
    await assertFails(tryMove(OWNER, 'assigned', 'pending', { patch: { assignedAt: new Date() } }));
  });
});

describe('delivering needs the payment (glp-domain §6.3)', () => {
  const deliver = (payment: unknown) =>
    tryMove(DRIVER, 'arrived', 'delivered', { patch: { payment } });

  it('takes Yape, Plin and cash with its change', async () => {
    await assertSucceeds(deliver({ method: 'plin', amountCents: TOTAL }));
    await assertSucceeds(
      deliver({ method: 'cash', amountCents: TOTAL, paidWithCents: 20000, changeCents: 9600 }),
    );
    await assertSucceeds(
      deliver({
        method: 'cash',
        amountCents: TOTAL,
        paidWithCents: TOTAL + MAX_CASH_OVERPAY_CENTS,
        changeCents: MAX_CASH_OVERPAY_CENTS,
      }),
    );
  });

  it.each([
    ['no payment', null],
    ['another amount', { method: 'yape', amountCents: TOTAL - 1 }],
    ['an unknown method', { method: 'card', amountCents: TOTAL }],
    ['cash without what was handed over', { method: 'cash', amountCents: TOTAL }],
    [
      'cash below the total',
      { method: 'cash', amountCents: TOTAL, paidWithCents: TOTAL - 100, changeCents: -100 },
    ],
    [
      'a wrong change',
      { method: 'cash', amountCents: TOTAL, paidWithCents: 20000, changeCents: 9000 },
    ],
    [
      `more than S/ ${MAX_CASH_OVERPAY_CENTS / 100} over the total`,
      {
        method: 'cash',
        amountCents: TOTAL,
        paidWithCents: TOTAL + MAX_CASH_OVERPAY_CENTS + 1,
        changeCents: MAX_CASH_OVERPAY_CENTS + 1,
      },
    ],
    [
      'half a cent',
      { method: 'cash', amountCents: TOTAL, paidWithCents: 20000.5, changeCents: 9600.5 },
    ],
    [
      'cash with an extra field',
      { method: 'cash', amountCents: TOTAL, paidWithCents: 20000, changeCents: 9600, tip: 0 },
    ],
    [
      'Yape with cash fields',
      { method: 'yape', amountCents: TOTAL, paidWithCents: TOTAL, changeCents: 0 },
    ],
  ])('refuses %s', async (_case, payment) => {
    await assertFails(deliver(payment));
  });
});

// The order keeps the reason alone; the note lives only in the log entry (PLAN §11, 2026-11-28).
describe('cancelling with a reason', () => {
  /** Cancels with `reason` in the order and in the entry, and `note` only in the entry. */
  const cancel = (
    actor: OrderActor,
    from: OrderStatus,
    { reason, note }: { reason: string; note: unknown },
  ) =>
    tryMove(actor, from, 'cancelled', {
      patch: { cancellation: { reason } },
      entry: { reason, note },
    });

  it.each(CANCEL_REASONS.filter((r) => r !== 'other'))(
    'lets the office cancel with %s',
    async (reason) => {
      await assertSucceeds(cancel(DISPATCHER, 'onTheWay', { reason, note: null }));
    },
  );

  it('asks a note for "other", and takes one with any reason', async () => {
    for (const from of ['pending', 'assigned', 'onTheWay', 'arrived'] as const) {
      await assertFails(cancel(OWNER, from, { reason: 'other', note: null }));
    }
    await assertSucceeds(cancel(OWNER, 'arrived', { reason: 'other', note: NOTE }));
    await assertSucceeds(cancel(DISPATCHER, 'assigned', { reason: 'other', note: NOTE }));
    await assertSucceeds(cancel(OWNER, 'pending', { reason: 'duplicate', note: NOTE }));
  });

  it(`takes a note of ${ORDER_NOTE_MAX_LENGTH} characters, from the office and from the customer`, async () => {
    const note = LONGEST_NOTE;
    for (const actor of [OWNER, DISPATCHER]) {
      await assertSucceeds(cancel(actor, 'assigned', { reason: 'other', note }));
    }
    await assertSucceeds(cancel(CUSTOMER, 'pending', { reason: 'customerRequest', note }));
  });

  it.each([
    ['no cancellation', null, null],
    ['no reason', {}, null],
    ['a text', 'duplicate', null],
    ['an unknown reason', { reason: 'bored' }, null],
    ['an extra field', { reason: 'duplicate', by: 'x' }, null],
    ['an empty note', { reason: 'duplicate', note: null }, null],
    ['the note of its entry', { reason: 'other', note: NOTE }, NOTE],
    ['a note its entry does not carry', { reason: 'duplicate', note: NOTE }, null],
  ])('refuses an order with %s in its cancellation', async (_case, cancellation, note) => {
    const reason = (cancellation as { reason?: string } | null)?.reason ?? null;
    await assertFails(
      tryMove(OWNER, 'assigned', 'cancelled', {
        patch: { cancellation },
        entry: { reason, note },
      }),
    );
  });

  it('refuses the customer leaving its note in the order', async () => {
    await assertFails(
      tryMove(CUSTOMER, 'pending', 'cancelled', {
        patch: { cancellation: { reason: 'customerRequest', note: NOTE } },
        entry: { note: NOTE },
      }),
    );
  });

  it.each([
    ['an empty note', ''],
    ['a blank note', '  '],
    ['a padded note', ` ${NOTE}`],
    ['a note without a letter or digit', '...'],
    ['a note with an invisible character', 'Cambio​de ruta'],
    ['a long note', 'a'.repeat(ORDER_NOTE_MAX_LENGTH + 1)],
    ['a number as its note', 7],
  ])('refuses an entry with %s, from the office and from the customer', async (_case, note) => {
    await assertFails(cancel(OWNER, 'assigned', { reason: 'other', note }));
    await assertFails(cancel(DISPATCHER, 'arrived', { reason: 'duplicate', note }));
    await assertFails(cancel(CUSTOMER, 'pending', { reason: 'customerRequest', note }));
  });

  it('refuses an entry without its note field', async () => {
    const { note: _dropped, ...entry } = attemptOf('assigned', 'cancelled', OWNER).entry;
    await assertFails(tryMove(OWNER, 'assigned', 'cancelled', { move: { entry } }));
  });

  it('lets the customer record only that it asked, with or without a note', async () => {
    await assertSucceeds(cancel(CUSTOMER, 'pending', { reason: 'customerRequest', note: null }));
    await assertSucceeds(cancel(CUSTOMER, 'pending', { reason: 'customerRequest', note: NOTE }));
    await assertFails(cancel(CUSTOMER, 'pending', { reason: 'noEmptyCylinder', note: null }));
    await assertFails(cancel(CUSTOMER, 'pending', { reason: 'other', note: NOTE }));
  });

  it("refuses the customer cancelling another customer's order", async () => {
    await assertFails(
      tryMove(CUSTOMER, 'pending', 'cancelled', { order: { customerUid: 'customer-2' } }),
    );
  });

  it('refuses an entry whose reason is not the one of the order', async () => {
    await assertFails(tryMove(OWNER, 'pending', 'cancelled', { entry: { reason: 'duplicate' } }));
    await assertFails(tryMove(OWNER, 'pending', 'cancelled', { entry: { reason: null } }));
    // "other" in the order cannot skip its note by naming another reason in the entry.
    await assertFails(
      tryMove(OWNER, 'pending', 'cancelled', {
        patch: { cancellation: { reason: 'other' } },
        entry: { reason: 'duplicate' },
      }),
    );
  });
});

describe('frozen at creation (glp-domain §6.4)', () => {
  it.each([
    ['the total', { totalCents: 1 }],
    ['the lines', { lines: [] }],
    ['the currency', { currency: 'USD' }],
    ['the customer', { customerUid: 'customer-2' }],
    ['the address', { address: { point: { lat: 0, lng: 0 }, line: 'Otra', reference: null } }],
    ['the creation date', { createdAt: new Date() }],
    ['the origin', { origin: 'phone' }],
    ['the rating', { rating: 5 }],
  ])('refuses changing %s with a change of status', async (_case, patch) => {
    await assertFails(tryMove(OWNER, 'assigned', 'cancelled', { patch }));
    await assertFails(tryMove(DRIVER, 'assigned', 'onTheWay', { patch }));
    await assertFails(tryMove(OWNER, 'pending', 'assigned', { patch }));
    await assertFails(tryMove(DRIVER, 'arrived', 'delivered', { patch }));
  });

  it('refuses any write that is not a change of status nor a rating', async () => {
    const id = orderId('plain');
    await seedOrder(env, id, storedOrder('pending'));
    const write = updateDoc(doc(verified(env, 'owner-a'), orderPath(A, id)), {
      customerName: 'Otra Persona',
      updatedAt: serverTimestamp(),
    });
    await assertFails(write);
  });
});

describe('rating (glp-domain §6.9)', () => {
  const rate = async (
    db: Db,
    rating: unknown,
    order: Record<string, unknown> = {},
    status: OrderStatus = 'delivered',
    d = A,
  ) => {
    const id = orderId('rated');
    await seedOrder(env, id, storedOrder(status, order), d);
    return updateDoc(doc(db, orderPath(d, id)), { rating, updatedAt: serverTimestamp() });
  };
  const customer = () => verified(env, CUSTOMER_UID);

  it(`lets its customer rate a delivered order from 1 to ${RATING_MAX}`, async () => {
    await assertSucceeds(rate(customer(), 1));
    await assertSucceeds(rate(customer(), RATING_MAX));
  });

  it.each([
    ['zero', 0],
    ['six', RATING_MAX + 1],
    ['a half', 3.5],
    ['a text', '5'],
  ])('refuses %s', async (_case, rating) => {
    await assertFails(rate(customer(), rating));
  });

  it('refuses a second rating, before delivery, by others, or with another field', async () => {
    await assertFails(rate(customer(), 4, { rating: 5 }));
    await assertFails(rate(customer(), 4, {}, 'arrived'));
    await assertFails(rate(customer(), 4, {}, 'cancelled'));
    await assertFails(rate(verified(env, 'customer-2'), 4));
    await assertFails(rate(verified(env, 'owner-a'), 4));
    await assertFails(rate(verified(env, 'driver-a'), 4));
    const id = orderId('extra');
    await seedOrder(env, id, storedOrder('delivered'));
    await assertFails(
      updateDoc(doc(customer(), orderPath(A, id)), {
        rating: 4,
        totalCents: 1,
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('refuses a rating that does not move updatedAt', async () => {
    const id = orderId('stale');
    await seedOrder(env, id, storedOrder('delivered'));
    await assertFails(updateDoc(doc(customer(), orderPath(A, id)), { rating: 5 }));
  });

  it('rates also while the distributor is read-only (not a business write)', async () => {
    await seedCatalog(env, WORLD.suspended.d);
    await assertSucceeds(rate(customer(), 5, {}, 'delivered', WORLD.suspended.d));
  });
});

describe('a read-only distributor (glp-domain §6.10)', () => {
  const S = WORLD.suspended.d;

  async function moveIn(actor: OrderActor, from: OrderStatus, to: OrderStatus, driverUid?: string) {
    const id = orderId('ro');
    const order = storedOrder(from, driverUid ? { driverUid } : {});
    await seedOrder(env, id, order, S);
    const attempt = attemptOf(from, to, actor);
    const entry = { ...attempt.entry, ...(driverUid ? { driverUid } : {}) };
    const assigning = to === 'assigned' && driverUid;
    if (assigning) await seedShiftOf(env, driverUid, {}, S);
    const shift = assigning ? shiftOf(driverUid) : undefined;
    const patch = { ...attempt.patch, ...(assigning ? { driverUid, shiftId: shift } : {}) };
    if (to === 'assigned') Object.assign(entry, { driverUid });
    return moveOrder(verified(env, actor.uid), { d: S, id, patch, entry, shift });
  }

  it('still lets the customer cancel its pending order', async () => {
    await assertSucceeds(moveIn(CUSTOMER, 'pending', 'cancelled'));
  });

  it('refuses every other change: office and driver', async () => {
    const owner: OrderActor = { uid: 'owner-suspended', role: 'owner' };
    const driver: OrderActor = { uid: 'driver-suspended', role: 'driver' };
    await assertFails(moveIn(owner, 'pending', 'cancelled'));
    await assertFails(moveIn(owner, 'pending', 'assigned', 'driver-suspended'));
    await assertFails(moveIn(driver, 'assigned', 'onTheWay', 'driver-suspended'));
    await assertFails(moveIn(driver, 'arrived', 'delivered', 'driver-suspended'));
  });
});

describe('isolation between distributors', () => {
  it('refuses the office and the driver of B on an order of A', async () => {
    await assertFails(tryMove({ uid: 'owner-b', role: 'owner' }, 'pending', 'cancelled'));
    await assertFails(
      tryMove({ uid: 'driver-b', role: 'driver' }, 'assigned', 'onTheWay', {
        order: { driverUid: 'driver-b' },
        entry: { driverUid: 'driver-b' },
      }),
    );
  });

  it('refuses a driver switched off, even on the order it carries', async () => {
    await assertFails(
      tryMove({ uid: INACTIVE_DRIVER, role: 'driver' }, 'assigned', 'onTheWay', {
        order: { driverUid: INACTIVE_DRIVER },
        entry: { driverUid: INACTIVE_DRIVER },
      }),
    );
  });

  it('refuses writing an entry into an order of another distributor', async () => {
    const id = orderId('inb');
    await seedOrder(env, id, storedOrder('pending'), WORLD.b.d);
    const owner = verified(env, 'owner-a');
    const batch = writeBatch(owner);
    const entry = entryId('cross');
    batch.set(
      doc(owner, entryPath(WORLD.b.d, id, entry)),
      logEntry({
        from: 'pending',
        to: 'cancelled',
        byUid: 'owner-a',
        byRole: 'owner',
        reason: 'duplicate',
      }),
    );
    batch.update(doc(owner, orderPath(WORLD.b.d, id)), {
      status: 'cancelled',
      cancelledAt: serverTimestamp(),
      cancellation: { reason: 'duplicate' },
      updatedAt: serverTimestamp(),
      lastEntryId: entry,
    });
    await assertFails(batch.commit());
  });
});
