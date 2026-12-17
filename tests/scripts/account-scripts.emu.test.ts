// PLAN 2.10: the local scripts that delete and export one account, run as a person would run
// them, against the emulators of this lane only.
import { execFile } from 'node:child_process';
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { get, ref, set } from 'firebase/database';
import { collection, doc, getDoc, getDocs, setDoc, Timestamp } from 'firebase/firestore';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { EMULATOR_HOST, EMULATOR_PROJECT_ID, emulatorPorts } from '../../scripts/lane-ports.mjs';
import {
  SEED_CREATED_AT,
  SEED_CUSTOMER_LOCATION,
  SEED_DISTRIBUTORS,
  SEED_INVITE_CODE,
  SEED_ORDER_IDS,
  SEED_PRIVACY_VERSION,
  SEED_SHIFT_IDS,
  SEED_TERMS_VERSION,
  SEED_USERS,
  seedMovementIdOf,
} from '../seed/data';
import { seedEmulators } from '../seed/seed';

const ports = emulatorPorts();
const EMULATOR_ENV = {
  FIRESTORE_EMULATOR_HOST: `${EMULATOR_HOST}:${ports.firestore}`,
  FIREBASE_AUTH_EMULATOR_HOST: `${EMULATOR_HOST}:${ports.auth}`,
  FIREBASE_DATABASE_EMULATOR_HOST: `${EMULATOR_HOST}:${ports.database}`,
};
/** The Realtime Database the app and the Admin SDK use (`{project}-default-rtdb`). */
const REALTIME_URL = `http://${EMULATOR_HOST}:${ports.database}?ns=${EMULATOR_PROJECT_ID}-default-rtdb`;
const NOT_A_DEMO_PROJECT = 'some-real-project';
const AT = Timestamp.fromDate(new Date('2026-02-01T12:00:00Z'));
/** PLAN 3.2: invitations tied to the customer's address, one waiting and one used. */
const WAITING_FOR_CUSTOMER = `distributors/${SEED_DISTRIBUTORS.b.id}/invites/InviteForCustomer001`;
const USED_BY_CUSTOMER = `distributors/${SEED_DISTRIBUTORS.a.id}/invites/InviteUsedByCustomer`;
const REVIEW_OF_A = `distributors/${SEED_DISTRIBUTORS.a.id}/private/review`;
const SEEDED_INVITE_OF_A = `distributors/${SEED_DISTRIBUTORS.a.id}/invites/${SEED_INVITE_CODE}`;
/** PLAN 3.4: the seed counts the stock of A as its founder; one more adjustment by the dispatcher. */
const MOVEMENTS_OF_OWNER_A = (SEED_DISTRIBUTORS.a.plantStock ?? []).map(
  ({ productId }) =>
    `distributors/${SEED_DISTRIBUTORS.a.id}/stockMovements/${seedMovementIdOf(SEED_DISTRIBUTORS.a.id, productId)}`,
);
const MOVEMENT_OF_DISPATCHER_A = `distributors/${SEED_DISTRIBUTORS.a.id}/stockMovements/MoveByDispatcherA000`;
const MOVEMENT_OF_OWNER_B = `distributors/${SEED_DISTRIBUTORS.b.id}/stockMovements/${seedMovementIdOf(SEED_DISTRIBUTORS.b.id, 'p00')}`;
/** PLAN 4.3: the orders of the customer (A: delivered, B: pending with its live order). */
const ORDER_DELIVERED_A = `distributors/${SEED_DISTRIBUTORS.a.id}/orders/${SEED_ORDER_IDS.deliveredA}`;
const ORDER_PENDING_B = `distributors/${SEED_DISTRIBUTORS.b.id}/orders/${SEED_ORDER_IDS.pendingB}`;
const ORDER_PHONE_A = `distributors/${SEED_DISTRIBUTORS.a.id}/orders/${SEED_ORDER_IDS.pendingPhoneA}`;
const ORDER_CLOSING_A = `distributors/${SEED_DISTRIBUTORS.a.id}/orders/${SEED_ORDER_IDS.deliveredClosingA}`;
const ORDER_CLOSING_A2 = `distributors/${SEED_DISTRIBUTORS.a.id}/orders/${SEED_ORDER_IDS.deliveredClosingA2}`;
const LIVE_ORDER_B = `distributors/${SEED_DISTRIBUTORS.b.id}/liveOrders/${SEED_USERS.customer.uid}`;
/** User 2026-11-22: who an order is for lives apart, by the id of the order. */
const contactOf = (orderPath: string) => orderPath.replace('/orders/', '/orderContacts/');
/** PLAN 5.1–5.2: the driver of A is out with helper h00; the driver of B waits for approval. */
const SHIFT_A = `distributors/${SEED_DISTRIBUTORS.a.id}/shifts/${SEED_SHIFT_IDS.approvedA}`;
const SHIFT_B = `distributors/${SEED_DISTRIBUTORS.b.id}/shifts/${SEED_SHIFT_IDS.requestedB}`;
const POINTER_A = `distributors/${SEED_DISTRIBUTORS.a.id}/driverShifts/${SEED_USERS.driverA.uid}`;
const POINTER_B = `distributors/${SEED_DISTRIBUTORS.b.id}/driverShifts/${SEED_USERS.driverB.uid}`;
const HELPER_A = `distributors/${SEED_DISTRIBUTORS.a.id}/helpers/h00`;
/** PLAN 5.5: the settlement of an earlier shift of the driver of A, with the owner's note. */
const SETTLEMENT_A = `distributors/${SEED_DISTRIBUTORS.a.id}/shiftSettlements/SettledShiftOfDrvA0`;
const SETTLEMENT_NOTE = 'Faltó un balón de 10 kg';
/** `zoneOf` of the domain: the centre of the hundredth-of-a-degree cell. */
const zoneOf = (point: { lat: number; lng: number }) => ({
  lat: (Math.floor(point.lat * 100) + 0.5) / 100,
  lng: (Math.floor(point.lng * 100) + 0.5) / 100,
});
const LIVE_ORDER_A = `distributors/${SEED_DISTRIBUTORS.a.id}/liveOrders/${SEED_USERS.customer.uid}`;
/** PLAN 4.4: A blocked the customer from its delivered order, and another account too. */
const BLOCK_OF_CUSTOMER_A = `distributors/${SEED_DISTRIBUTORS.a.id}/blockedCustomers/${SEED_USERS.customer.uid}`;
const BLOCK_OF_ANOTHER_A = `distributors/${SEED_DISTRIBUTORS.a.id}/blockedCustomers/some-other-account`;
const BLOCK_REASON = 'Tres pedidos que nunca se recibieron';
const RATING_OF_DELIVERED_A = `distributors/${SEED_DISTRIBUTORS.a.id}/ratings/${SEED_ORDER_IDS.deliveredA}`;
const ENTRY_NOTE = 'Tocar el timbre fuerte';
const entryOf = (orderPath: string, index: number) =>
  `${orderPath}/history/${orderPath.split('/').pop()?.slice(0, 18)}E${index}`;
const firstEntryOf = (orderPath: string) => entryOf(orderPath, 0);
/** A note staff wrote in the same log, of a cancellation say: notes live only there. */
const STAFF_ENTRY_NOTE = 'Llamar a la vecina del 2.° piso';
/** The date of everything the seed writes, as the export prints a timestamp. */
const SEEDED_AT = new Date(SEED_CREATED_AT).toISOString();

interface Run {
  code: number;
  stdout: string;
  stderr: string;
}

/** Runs one of the scripts with `node`, the way its header says. */
function run(script: string, args: string[], env: Record<string, string> = EMULATOR_ENV) {
  const withoutEmulators = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.includes('EMULATOR_HOST')),
  );
  return new Promise<Run>((resolve) => {
    execFile(
      process.execPath,
      [`scripts/${script}`, ...args],
      { env: { ...withoutEmulators, ...env } },
      (error, stdout, stderr) => {
        const code = error && typeof error.code === 'number' ? error.code : error ? 1 : 0;
        resolve({ code, stdout, stderr });
      },
    );
  });
}

const forUid = (uid: string, ...flags: string[]) => [
  '--project',
  EMULATOR_PROJECT_ID,
  '--uid',
  uid,
  ...flags,
];

async function accountExists(uid: string): Promise<boolean> {
  const url = `http://${EMULATOR_HOST}:${ports.auth}/identitytoolkit.googleapis.com/v1/projects/${EMULATOR_PROJECT_ID}/accounts:lookup`;
  const response = await fetch(url, {
    method: 'POST',
    // `owner` is the emulator's admin bearer; it means nothing outside the emulator.
    headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({ localId: [uid] }),
  });
  const { users } = (await response.json()) as { users?: unknown[] };
  return (users ?? []).length > 0;
}

let env: RulesTestEnvironment;

/** Reads one document as the platform would, with the rules out of the way. */
async function stored(path: string) {
  let data: Record<string, unknown> | undefined;
  await env.withSecurityRulesDisabled(async (context) => {
    data = (await getDoc(doc(context.firestore(), path))).data();
  });
  return data;
}

/** Reads or writes a node of Realtime Database with the rules out of the way. */
async function realtimeAt(path: string, value?: unknown): Promise<unknown> {
  let found: unknown;
  await env.withSecurityRulesDisabled(async (context) => {
    const node = ref(context.database(REALTIME_URL), path);
    if (value !== undefined) await set(node, value);
    found = (await get(node)).val();
  });
  return found;
}

async function countIn(path: string) {
  let size = 0;
  await env.withSecurityRulesDisabled(async (context) => {
    size = (await getDocs(collection(context.firestore(), path))).size;
  });
  return size;
}

beforeAll(async () => {
  await seedEmulators();
  env = await initializeTestEnvironment({
    projectId: EMULATOR_PROJECT_ID,
    firestore: { host: EMULATOR_HOST, port: ports.firestore },
    database: { host: EMULATOR_HOST, port: ports.database },
  });
  await env.withSecurityRulesDisabled(async (context) => {
    const address = {
      label: 'Casa',
      addressLine: 'Calle Uno 123',
      reference: '',
      location: { lat: -12.05, lng: -77.04 },
      createdAt: AT,
      updatedAt: AT,
    };
    await setDoc(
      doc(context.firestore(), `users/${SEED_USERS.customer.uid}/addresses/a0`),
      address,
    );
    await setDoc(doc(context.firestore(), `users/${SEED_USERS.ownerA.uid}/addresses/a0`), address);
    const tiedToCustomer = {
      role: 'driver',
      email: SEED_USERS.customer.email,
      distributorName: SEED_DISTRIBUTORS.b.name,
      createdAt: AT,
      updatedAt: AT,
    };
    await setDoc(doc(context.firestore(), WAITING_FOR_CUSTOMER), {
      ...tiedToCustomer,
      status: 'pending',
      createdBy: SEED_USERS.ownerB.uid,
    });
    await setDoc(doc(context.firestore(), USED_BY_CUSTOMER), {
      ...tiedToCustomer,
      distributorName: SEED_DISTRIBUTORS.a.name,
      status: 'accepted',
      createdBy: SEED_USERS.ownerA.uid,
      acceptedBy: SEED_USERS.customer.uid,
      acceptedAt: AT,
    });
    await setDoc(doc(context.firestore(), REVIEW_OF_A), { note: 'Revisa el RUC.', writtenAt: AT });
    await setDoc(doc(context.firestore(), SETTLEMENT_A), {
      driverUid: SEED_USERS.driverA.uid,
      lines: {
        p00: {
          returnedFull: 1,
          expectedFull: 2,
          fullMismatch: -1,
          emptiesReceived: 4,
          expectedEmpties: 4,
          emptiesMismatch: 0,
        },
      },
      cashReceivedCents: 20800,
      expectedCashCents: 20800,
      cashMismatchCents: 0,
      note: SETTLEMENT_NOTE,
      declaredStartOdometerKm: 12000,
      startOdometerKm: 12000,
      declaredEndOdometerKm: 12067,
      endOdometerKm: 12067,
      settledBy: SEED_USERS.ownerA.uid,
      settledAt: AT,
    });
    await setDoc(doc(context.firestore(), MOVEMENT_OF_DISPATCHER_A), {
      kind: 'adjustment',
      productId: 'p00',
      reason: 'damaged',
      note: null,
      fullDelta: -1,
      emptyDelta: 0,
      fullAfter: 39,
      emptyAfter: 12,
      authorUid: SEED_USERS.dispatcherA.uid,
      authorName: SEED_USERS.dispatcherA.displayName,
      createdAt: AT,
    });
    const block = {
      orderId: SEED_ORDER_IDS.deliveredA,
      blockedBy: SEED_USERS.dispatcherA.uid,
      blockedAt: AT,
      reason: BLOCK_REASON,
    };
    await setDoc(doc(context.firestore(), BLOCK_OF_CUSTOMER_A), block);
    await setDoc(doc(context.firestore(), BLOCK_OF_ANOTHER_A), { ...block, reason: null });
    // The rating the customer gave to the delivery of its order (user, 2026-12-13).
    await setDoc(doc(context.firestore(), RATING_OF_DELIVERED_A), {
      customerUid: SEED_USERS.customer.uid,
      driverUid: SEED_USERS.driverA.uid,
      score: 2,
      createdAt: AT,
    });
    // A note the customer wrote in the log of its order (a cancellation note, say).
    await setDoc(
      doc(context.firestore(), firstEntryOf(ORDER_DELIVERED_A)),
      { note: ENTRY_NOTE },
      { merge: true },
    );
    await setDoc(
      doc(context.firestore(), entryOf(ORDER_DELIVERED_A, 1)),
      { note: STAFF_ENTRY_NOTE },
      { merge: true },
    );
  });
});

afterAll(async () => {
  await env.cleanup();
});

describe('safety pattern of the account scripts', () => {
  it.each(['delete-account.mjs', 'export-account.mjs'])(
    '%s refuses a real project without the explicit confirmation, before touching anything',
    async (script) => {
      const args = ['--project', NOT_A_DEMO_PROJECT, '--uid', SEED_USERS.customer.uid];
      const result = await run(script, args, {});

      expect(result.code).toBe(1);
      expect(result.stderr).toContain('--yes-real-project');
      expect(result.stdout).toBe('');
    },
  );

  it.each(['delete-account.mjs', 'export-account.mjs'])(
    '%s refuses to run with only one of the two emulators configured',
    async (script) => {
      const half = { FIRESTORE_EMULATOR_HOST: EMULATOR_ENV.FIRESTORE_EMULATOR_HOST };
      const result = await run(script, forUid(SEED_USERS.customer.uid), half);

      expect(result.code).toBe(1);
      expect(result.stderr).toContain('FIREBASE_AUTH_EMULATOR_HOST');
    },
  );

  it('delete-account.mjs refuses the emulator of Realtime Database alone (PLAN 6.1)', async () => {
    const onlyDatabase = {
      FIREBASE_DATABASE_EMULATOR_HOST: EMULATOR_ENV.FIREBASE_DATABASE_EMULATOR_HOST,
    };
    const result = await run(
      'delete-account.mjs',
      ['--project', NOT_A_DEMO_PROJECT, '--uid', SEED_USERS.customer.uid, '--yes-real-project'],
      onlyDatabase,
    );

    expect(result.code).toBe(1);
    expect(result.stderr).toContain('FIREBASE_DATABASE_EMULATOR_HOST');
    expect(result.stdout).toBe('');
  });

  it.each([
    ['without a project', ['--uid', 'seed-cliente'], EMULATOR_ENV, '--project'],
    ['without a uid', ['--project', EMULATOR_PROJECT_ID], EMULATOR_ENV, '--uid'],
    ['with a demo project and no emulators', forUid('seed-cliente'), {}, 'demo-'],
    ['with an option it does not know', forUid('seed-cliente', '--all'), EMULATOR_ENV, '--all'],
  ])('delete-account.mjs refuses to run %s', async (_case, args, variables, mention) => {
    const result = await run('delete-account.mjs', args, variables);

    expect(result.code).toBe(1);
    expect(result.stderr).toContain(mention);
  });
});

describe('export-account.mjs', () => {
  it('exports everything stored about a founder as JSON', async () => {
    const { ownerA } = SEED_USERS;

    const result = await run('export-account.mjs', forUid(ownerA.uid));

    expect(result.code).toBe(0);
    const exported = JSON.parse(result.stdout) as Record<string, unknown>;
    expect(exported).toMatchObject({
      uid: ownerA.uid,
      signInAccount: { email: ownerA.email, emailVerified: true },
      profile: {
        displayName: ownerA.displayName,
        phone: ownerA.phone,
        terms: { version: SEED_TERMS_VERSION },
      },
      addresses: [{ id: 'a0', label: 'Casa' }],
      // PLAN 2.11: the history of acceptances is part of what is stored about the person.
      legalAcceptances: [
        { id: `privacy-${SEED_PRIVACY_VERSION}`, document: 'privacy', acceptedAt: SEEDED_AT },
        { id: `terms-${SEED_TERMS_VERSION}`, document: 'terms', acceptedAt: SEEDED_AT },
      ],
      memberships: [{ role: 'owner', distributorId: SEED_DISTRIBUTORS.a.id }],
      isPlatformAdmin: false,
      foundedDistributors: [
        {
          distributorId: SEED_DISTRIBUTORS.a.id,
          publicProfile: { name: SEED_DISTRIBUTORS.a.name },
          control: { status: 'active', ownerUid: ownerA.uid },
          privateSettings: { ownerEmail: ownerA.email },
          // PLAN 3.2: the text of the note of the platform to the founder.
          reviewNote: { note: 'Revisa el RUC.' },
        },
      ],
    });
    expect(result.stdout).not.toMatch(/passwordHash|passwordSalt/);
  });

  // PLAN 3.2: an invitation keeps the address it is tied to, readable by whoever has the link.
  it('exports the invitations tied to the e-mail of the account', async () => {
    const result = await run('export-account.mjs', forUid(SEED_USERS.customer.uid));

    const { invitations } = JSON.parse(result.stdout) as { invitations: { path: string }[] };
    expect(invitations.map((invite) => invite.path).sort()).toEqual(
      [USED_BY_CUSTOMER, WAITING_FOR_CUSTOMER].sort(),
    );
  });

  // PLAN 3.4: the log of the plant stock keeps the name of whoever adjusted it.
  it('exports the stock adjustments the account made, and only those', async () => {
    const { ownerA } = SEED_USERS;

    const result = await run('export-account.mjs', forUid(ownerA.uid));

    const { stockAdjustments } = JSON.parse(result.stdout) as {
      stockAdjustments: { path: string; authorUid: string; authorName: string }[];
    };
    expect(MOVEMENTS_OF_OWNER_A.length).toBeGreaterThan(0);
    expect(stockAdjustments.map((movement) => movement.path).sort()).toEqual(
      [...MOVEMENTS_OF_OWNER_A].sort(),
    );
    for (const movement of stockAdjustments) {
      expect(movement).toMatchObject({
        authorUid: ownerA.uid,
        authorName: ownerA.displayName,
        kind: 'adjustment',
        createdAt: SEEDED_AT,
      });
    }
  });

  // PLAN 4.3: a customer gets its orders with their log; a member of staff only what it wrote.
  it('exports the orders of a customer with their log and its live-order pointer', async () => {
    const { customer } = SEED_USERS;

    const result = await run('export-account.mjs', forUid(customer.uid));

    const exported = JSON.parse(result.stdout) as {
      orders: {
        path: string;
        contact: { path: string; customerName: string } | null;
        history: { id: string }[];
      }[];
      liveOrders: { path: string; orderId: string }[];
      blocks: unknown[];
      ratingsGiven: unknown[];
      orderLogEntriesAsStaff: unknown[];
    };
    expect(exported.ratingsGiven).toEqual([
      {
        path: RATING_OF_DELIVERED_A,
        customerUid: customer.uid,
        driverUid: SEED_USERS.driverA.uid,
        score: 2,
        createdAt: AT.toDate().toISOString(),
      },
    ]);
    // PLAN 4.4: the app never shows a block to the account; the right of access does.
    expect(exported.blocks).toEqual([
      {
        path: BLOCK_OF_CUSTOMER_A,
        orderId: SEED_ORDER_IDS.deliveredA,
        blockedBy: SEED_USERS.dispatcherA.uid,
        blockedAt: AT.toDate().toISOString(),
        reason: BLOCK_REASON,
      },
    ]);
    expect(exported.orders.map((order) => order.path).sort()).toEqual(
      [ORDER_DELIVERED_A, ORDER_PENDING_B].sort(),
    );
    const delivered = exported.orders.find((order) => order.path === ORDER_DELIVERED_A);
    expect(delivered).toMatchObject({
      zone: zoneOf(SEED_CUSTOMER_LOCATION),
      contact: {
        path: contactOf(ORDER_DELIVERED_A),
        customerUid: customer.uid,
        customerName: customer.displayName,
        customerPhone: customer.phone,
        address: { line: 'Calle Ejemplo 123', point: SEED_CUSTOMER_LOCATION },
      },
    });
    expect(delivered?.history.length).toBe(5);
    expect(exported.liveOrders.map((live) => live.path).sort()).toEqual(
      [LIVE_ORDER_A, LIVE_ORDER_B].sort(),
    );
    expect(exported.orderLogEntriesAsStaff).toEqual([]);
  });

  it('exports to a member of staff the log entries it wrote, and no order of anybody', async () => {
    const { dispatcherA } = SEED_USERS;

    const result = await run('export-account.mjs', forUid(dispatcherA.uid));

    const exported = JSON.parse(result.stdout) as {
      orders: unknown[];
      liveOrders: unknown[];
      orderLogEntriesAsStaff: { path: string; byUid: string; byRole: string }[];
    };
    expect(exported.orders).toEqual([]);
    expect(exported.liveOrders).toEqual([]);
    // PLAN 5.5: it also took the two phone orders of the closing shift of the seed.
    expect(exported.orderLogEntriesAsStaff.map((entry) => entry.path)).toEqual([
      firstEntryOf(ORDER_PHONE_A),
      firstEntryOf(ORDER_CLOSING_A),
      firstEntryOf(ORDER_CLOSING_A2),
    ]);
    expect(exported.orderLogEntriesAsStaff[0]).toMatchObject({
      byUid: dispatcherA.uid,
      byRole: 'dispatcher',
    });
    expect(result.stdout).not.toContain('R. Vecina');
    expect(result.stdout).not.toContain('900000052');
    // It approved the shift of the driver of A: that shift is the driver's, not its own.
    expect(JSON.parse(result.stdout)).toMatchObject({
      shifts: [],
      driverShiftPointers: [],
      shiftSettlements: [],
    });
  });

  // PLAN 5.1–5.2: a driver gets its shifts, with the copy of its name, and its pointer.
  it('exports the shifts a driver opened and its shift pointer, and no order contact', async () => {
    const { driverA } = SEED_USERS;

    const result = await run('export-account.mjs', forUid(driverA.uid));

    const exported = JSON.parse(result.stdout) as {
      shifts: { path: string }[];
      driverShiftPointers: { path: string }[];
      shiftSettlements: { path: string }[];
    };
    expect(exported.shifts).toEqual([
      expect.objectContaining({
        path: SHIFT_A,
        driverUid: driverA.uid,
        driverName: driverA.displayName,
        status: 'approved',
        helper: { helperId: 'h00', name: 'P. Ayudante' },
      }),
    ]);
    expect(exported.driverShiftPointers).toEqual([
      expect.objectContaining({ path: POINTER_A, shiftId: SEED_SHIFT_IDS.approvedA }),
    ]);
    // PLAN 5.5: the settlements of its shifts, the owner's note included (legal review).
    expect(exported.shiftSettlements).toEqual([
      expect.objectContaining({
        path: SETTLEMENT_A,
        driverUid: driverA.uid,
        note: SETTLEMENT_NOTE,
        settledBy: SEED_USERS.ownerA.uid,
      }),
    ]);
    expect(result.stdout).not.toContain(SEED_USERS.customer.phone);
    // The driver never reads a rating about it, nor who gave it (user, 2026-12-13).
    expect(result.stdout).not.toContain(RATING_OF_DELIVERED_A);
    expect(JSON.parse(result.stdout)).toMatchObject({ ratingsGiven: [] });
  });

  it('exports an account that only signed in, with nothing else to show', async () => {
    const result = await run('export-account.mjs', forUid(SEED_USERS.noProfile.uid));

    expect(JSON.parse(result.stdout)).toMatchObject({
      signInAccount: { email: SEED_USERS.noProfile.email },
      profile: null,
      addresses: [],
      legalAcceptances: [],
      memberships: [],
      stockAdjustments: [],
      orders: [],
      liveOrders: [],
      blocks: [],
      orderLogEntriesAsStaff: [],
      shifts: [],
      driverShiftPointers: [],
      shiftSettlements: [],
      foundedDistributors: [],
    });
  });
});

describe('delete-account.mjs', () => {
  it('changes nothing in a dry run, and says what it would do', async () => {
    const { customer } = SEED_USERS;

    const result = await run('delete-account.mjs', forUid(customer.uid, '--dry-run'));

    expect(result.code).toBe(0);
    expect(result.stdout).toContain('DRY RUN');
    expect(result.stdout).toContain('addresses deleted: 1');
    expect(result.stdout).toContain('history of acceptances, entries deleted: 2');
    expect(result.stdout).toContain(
      'contacts of the orders it placed (name, phone, address, pin), deleted: 2',
    );
    expect(result.stdout).toContain('live-order pointers deleted: 2');
    expect(result.stdout).toContain('blocks of the account by a distributor, deleted: 1');
    expect(await stored(BLOCK_OF_CUSTOMER_A)).toBeDefined();
    expect(await stored(contactOf(ORDER_DELIVERED_A))).toMatchObject({
      customerName: customer.displayName,
    });
    expect(await stored(LIVE_ORDER_B)).toBeDefined();
    expect(await stored(`users/${customer.uid}`)).toBeDefined();
    expect(await countIn(`users/${customer.uid}/acceptances`)).toBe(2);
    expect(await accountExists(customer.uid)).toBe(true);
  });

  it('deletes a customer: sign-in account, profile, addresses and history of acceptances', async () => {
    const { customer } = SEED_USERS;

    const result = await run('delete-account.mjs', forUid(customer.uid));

    expect(result.code).toBe(0);
    expect(result.stdout).toContain('notes removed from the logs of those orders: 2');
    expect(await accountExists(customer.uid)).toBe(false);
    expect(await stored(`users/${customer.uid}`)).toBeUndefined();
    expect(await countIn(`users/${customer.uid}/addresses`)).toBe(0);
    expect(await countIn(`users/${customer.uid}/acceptances`)).toBe(0);
  });

  // PLAN 3.2: a waiting invitation without its address would open to anyone with the link.
  it('deleted the waiting invitation tied to its e-mail and emptied the used one', async () => {
    expect(await stored(WAITING_FOR_CUSTOMER)).toBeUndefined();
    expect(await stored(USED_BY_CUSTOMER)).toMatchObject({ status: 'accepted', email: null });
  });

  // PLAN 4.3, privacy policy §6: the order stays for the distributor's records, without the person.
  it('deletes the contact of the orders of a customer, keeps their amounts and dates, and deletes its live order', async () => {
    const delivered = await stored(ORDER_DELIVERED_A);
    const pending = await stored(ORDER_PENDING_B);

    for (const order of [delivered, pending]) {
      expect(order).toMatchObject({
        customerUid: SEED_USERS.customer.uid,
        currency: 'PEN',
        // Only the cell of about a kilometre is left of where it went.
        zone: zoneOf(SEED_CUSTOMER_LOCATION),
      });
      expect(Object.keys(order ?? {})).not.toContain('customerName');
      expect(Object.keys(order ?? {})).not.toContain('address');
    }
    expect(await stored(contactOf(ORDER_DELIVERED_A))).toBeUndefined();
    expect(await stored(contactOf(ORDER_PENDING_B))).toBeUndefined();
    expect(delivered).toMatchObject({
      status: 'delivered',
      totalCents: 9600,
      payment: { method: 'cash' },
    });
    expect(delivered?.lines).toHaveLength(1);
    expect(await stored(LIVE_ORDER_A)).toBeUndefined();
    expect(await stored(LIVE_ORDER_B)).toBeUndefined();
    expect(await countIn(`${ORDER_DELIVERED_A}/history`)).toBe(5);
    expect(await stored(firstEntryOf(ORDER_DELIVERED_A))).toMatchObject({
      note: null,
      byUid: SEED_USERS.customer.uid,
    });
    // Privacy §6: every note in the customer's orders goes, also one staff wrote.
    expect(await stored(entryOf(ORDER_DELIVERED_A, 1))).toMatchObject({ note: null });
  });

  // Privacy §6: the rating stays with the order, naming a uid that is no longer an account.
  it('keeps the rating the customer gave, like the rest of the order', async () => {
    expect(await stored(RATING_OF_DELIVERED_A)).toMatchObject({
      customerUid: SEED_USERS.customer.uid,
      driverUid: SEED_USERS.driverA.uid,
      score: 2,
    });
  });

  // PLAN 4.4, privacy §6: the uid never signs in again, so its block protects nothing.
  it('deletes the blocks of the customer and leaves those of other accounts', async () => {
    expect(await stored(BLOCK_OF_CUSTOMER_A)).toBeUndefined();
    expect(await stored(BLOCK_OF_ANOTHER_A)).toMatchObject({ reason: null });
  });

  it('leaves the phone orders of the distributor, with their customers, alone', async () => {
    expect(await stored(contactOf(ORDER_PHONE_A))).toMatchObject({
      customerUid: null,
      customerName: 'R. Vecina',
      customerPhone: '900000052',
    });
  });

  it('anonymises the membership of a member of the staff and leaves the distributor working', async () => {
    const { driverB } = SEED_USERS;
    const { b } = SEED_DISTRIBUTORS;
    // PLAN 6.1 (§11 2026-12-16): it publishes under the key of B and tracks an order.
    const OLD_KEY = 'OldKeyOfB00000000000';
    const ORDER_KEY = 'TrackOfDriverB000001';
    const position = { lat: -12.05, lng: -77.04, accuracy: 5, online: true, ts: 1 };
    await env.withSecurityRulesDisabled((context) =>
      setDoc(doc(context.firestore(), `distributors/${b.id}/trackingKeys/current`), {
        key: OLD_KEY,
        rotatedAt: AT,
        rotatedBy: 'owner-b',
      }),
    );
    await realtimeAt(`publishers/${driverB.uid}`, {
      location: `${b.id}/${OLD_KEY}`,
      tracking: ORDER_KEY,
    });
    await realtimeAt(`locations/${b.id}/${OLD_KEY}`, {
      [driverB.uid]: { ...position, state: 'busy' },
      'colleague-b': { ...position, state: 'free' },
    });
    await realtimeAt(`orderTracking/${ORDER_KEY}`, {
      [driverB.uid]: position,
      'another-driver': position,
    });

    const result = await run('delete-account.mjs', forUid(driverB.uid));
    expect(result.stdout).toContain('live positions in Realtime Database, nodes removed: 3');
    expect(await realtimeAt(`publishers/${driverB.uid}`)).toBeNull();
    expect(await realtimeAt(`locations/${b.id}/${OLD_KEY}`)).toBeNull();
    expect(await realtimeAt(`orderTracking/${ORDER_KEY}/${driverB.uid}`)).toBeNull();
    expect(await realtimeAt(`orderTracking/${ORDER_KEY}/another-driver`)).not.toBeNull();

    expect(await stored(`distributors/${b.id}/members/${driverB.uid}`)).toMatchObject({
      uid: driverB.uid,
      displayName: 'Cuenta eliminada',
      active: false,
      role: 'driver',
    });
    expect(await stored(`distributors/${b.id}/private/control`)).toMatchObject({
      status: 'active',
    });
    expect(await stored(`distributors/${b.id}`)).toMatchObject({ acceptingOrders: true });
    expect(await accountExists(driverB.uid)).toBe(false);
    // PLAN 6.1: the key of the live positions is renewed, as when the app switches someone off.
    const renewed = await stored(`distributors/${b.id}/trackingKeys/current`);
    expect(renewed).toMatchObject({ rotatedBy: driverB.uid });
    expect(renewed?.key).not.toBe(OLD_KEY);
    expect(String(renewed?.key)).toMatch(/^[A-Za-z0-9]{20}$/);
    // PLAN 5.1–5.2: its shift stays, without its name; its pointer goes.
    expect(await stored(SHIFT_B)).toMatchObject({
      driverUid: driverB.uid,
      driverName: 'Cuenta eliminada',
      status: 'requested',
    });
    expect(await stored(POINTER_B)).toBeUndefined();
  });

  it('in a dry run, counts the stock adjustments whose name it would replace, and keeps it', async () => {
    const { ownerA } = SEED_USERS;

    const result = await run('delete-account.mjs', forUid(ownerA.uid, '--dry-run'));

    expect(result.stdout).toContain(
      `stock adjustments it made, its name replaced: ${MOVEMENTS_OF_OWNER_A.length}`,
    );
    for (const path of MOVEMENTS_OF_OWNER_A) {
      expect(await stored(path)).toMatchObject({ authorName: ownerA.displayName });
    }
  });

  it('suspends what a founder founded and empties its personal data there', async () => {
    const { ownerA, dispatcherA } = SEED_USERS;
    const { a } = SEED_DISTRIBUTORS;

    const result = await run('delete-account.mjs', forUid(ownerA.uid));

    expect(result.stdout).toContain(`${a.id} (3 other active member(s)`);
    expect(await stored(`distributors/${a.id}/private/control`)).toMatchObject({
      status: 'suspended',
      ownerUid: ownerA.uid,
    });
    expect(await stored(`distributors/${a.id}`)).toMatchObject({
      acceptingOrders: false,
      name: a.name,
    });
    expect(await stored(`distributors/${a.id}/private/settings`)).toMatchObject({
      ownerName: 'Cuenta eliminada',
      ownerPhone: '',
      ownerEmail: '',
      // PLAN 2.11: the verification data may be personal (a natural person's RUC).
      taxId: '',
      legalName: '',
      hydrocarbonsRegistry: '',
    });
    expect(await stored(`distributors/${a.id}/members/${ownerA.uid}`)).toMatchObject({
      displayName: 'Cuenta eliminada',
      active: false,
    });
    expect(await stored(`distributors/${a.id}/members/${dispatcherA.uid}`)).toMatchObject({
      displayName: dispatcherA.displayName,
      active: true,
    });
    // PLAN 3.2: the note may talk about the RUC. The invitation it created stays as it was,
    // without its name; the rules no longer honour it, its author is switched off (2026-10-16).
    expect(await stored(REVIEW_OF_A)).toBeUndefined();
    expect(await stored(SEEDED_INVITE_OF_A)).toMatchObject({
      status: 'pending',
      invitedByName: 'Cuenta eliminada',
    });
    expect(await stored(`users/${ownerA.uid}`)).toBeUndefined();
    expect(await countIn(`users/${ownerA.uid}/addresses`)).toBe(0);
    expect(await accountExists(ownerA.uid)).toBe(false);
  });

  // PLAN 3.4, privacy policy §6: the adjustment stays as the record of the stock, without the name.
  it('replaces the name in the stock adjustments of the account and keeps the rest of them', async () => {
    const { ownerA, dispatcherA } = SEED_USERS;
    const stockOfA = SEED_DISTRIBUTORS.a.plantStock ?? [];

    for (const [index, path] of MOVEMENTS_OF_OWNER_A.entries()) {
      expect(await stored(path)).toMatchObject({
        authorName: 'Cuenta eliminada',
        authorUid: ownerA.uid,
        kind: 'adjustment',
        productId: stockOfA[index]?.productId,
        fullAfter: stockOfA[index]?.full,
        emptyAfter: stockOfA[index]?.empty,
      });
    }
    expect(await stored(MOVEMENT_OF_DISPATCHER_A)).toMatchObject({
      authorUid: dispatcherA.uid,
      authorName: dispatcherA.displayName,
    });
  });

  it('revokes the platform admin grant of an admin', async () => {
    await run('delete-account.mjs', forUid(SEED_USERS.admin.uid));

    expect(await stored(`platformAdmins/${SEED_USERS.admin.uid}`)).toBeUndefined();
  });

  it('can be run again: it finds nothing left and does not fail', async () => {
    const result = await run('delete-account.mjs', forUid(SEED_USERS.customer.uid));

    expect(result.code).toBe(0);
    expect(result.stdout).toContain('profile was deleted: there was none');
    expect(result.stdout).toContain('sign-in account: already gone');
  });

  it('run again for a founder, finds no stock adjustment left with its name', async () => {
    const result = await run('delete-account.mjs', forUid(SEED_USERS.ownerA.uid));

    expect(result.code).toBe(0);
    expect(result.stdout).toContain('stock adjustments it made, its name replaced: 0');
  });

  it('deleting a member of staff leaves the orders and their log as they were', async () => {
    const before = await stored(ORDER_DELIVERED_A);
    const settlement = await stored(SETTLEMENT_A);

    const result = await run('delete-account.mjs', forUid(SEED_USERS.driverA.uid));

    expect(result.code).toBe(0);
    expect(result.stdout).toContain(
      'contacts of the orders it placed (name, phone, address, pin), deleted: 0',
    );
    expect(result.stdout).toContain('shifts it drove, its name replaced: 1');
    expect(result.stdout).toContain('shift pointers deleted: 1');
    expect(result.stdout).toContain(
      'settlements of its shifts, kept as they are (no name in them): 1',
    );
    // PLAN 5.5, legal review 2026-12-15: the settlement stays, uid and note untouched.
    expect(await stored(SETTLEMENT_A)).toEqual(settlement);
    expect(settlement).toMatchObject({ driverUid: SEED_USERS.driverA.uid, note: SETTLEMENT_NOTE });
    expect(await stored(ORDER_DELIVERED_A)).toEqual(before);
    expect(before).toMatchObject({ driverUid: SEED_USERS.driverA.uid });
    expect(await stored(SHIFT_A)).toMatchObject({
      driverUid: SEED_USERS.driverA.uid,
      driverName: 'Cuenta eliminada',
      approvedLoad: { p00: 6, p01: 2, p03: 2 },
    });
    expect(await stored(POINTER_A)).toBeUndefined();
  });

  // PLAN 3.2: a helper has no account; it goes by distributor and slot.
  it('forgets a helper: its slot and the copies of its name in shifts, in a dry run first', async () => {
    const helper = ['--project', EMULATOR_PROJECT_ID, '--distributor', SEED_DISTRIBUTORS.a.id];

    const dry = await run('delete-account.mjs', [...helper, '--helper', 'h00', '--dry-run']);
    expect(dry.code).toBe(0);
    expect(dry.stdout).toContain('DRY RUN');
    expect(dry.stdout).toContain('shifts it went out on, its name replaced: 1');
    expect(await stored(HELPER_A)).toMatchObject({ name: 'P. Ayudante', active: true });

    const done = await run('delete-account.mjs', [...helper, '--helper', 'h00']);
    expect(done.code).toBe(0);
    expect(await stored(HELPER_A)).toMatchObject({ name: 'Cuenta eliminada', active: false });
    expect(await stored(SHIFT_A)).toMatchObject({
      helper: { helperId: 'h00', name: 'Cuenta eliminada' },
    });

    const again = await run('delete-account.mjs', [...helper, '--helper', 'h00']);
    expect(again.stdout).toContain('already done');
    expect(again.stdout).toContain('shifts it went out on, its name replaced: 0');
  });

  it('refuses a helper that is not a slot, or a helper and an account at once', async () => {
    const base = ['--project', EMULATOR_PROJECT_ID, '--distributor', SEED_DISTRIBUTORS.a.id];

    expect((await run('delete-account.mjs', [...base, '--helper', 'h99'])).code).not.toBe(0);
    const both = [...base, '--helper', 'h01', '--uid', SEED_USERS.ownerB.uid];
    expect((await run('delete-account.mjs', both)).code).not.toBe(0);
    expect(await accountExists(SEED_USERS.ownerB.uid)).toBe(true);
  });

  it('run again for a customer, finds no order left to clear', async () => {
    const result = await run('delete-account.mjs', forUid(SEED_USERS.customer.uid));

    expect(result.stdout).toContain(
      'contacts of the orders it placed (name, phone, address, pin), deleted: 0',
    );
    expect(result.stdout).toContain('notes removed from the logs of those orders: 0');
    expect(result.stdout).toContain('live-order pointers deleted: 0');
    expect(result.stdout).toContain('blocks of the account by a distributor, deleted: 0');
  });

  it('leaves every other account alone', async () => {
    const { ownerB } = SEED_USERS;

    expect(await accountExists(ownerB.uid)).toBe(true);
    expect(await stored(`users/${ownerB.uid}`)).toMatchObject({ displayName: ownerB.displayName });
    expect(await stored(`distributors/${SEED_DISTRIBUTORS.b.id}/private/settings`)).toMatchObject({
      ownerEmail: ownerB.email,
    });
    expect(await stored(MOVEMENT_OF_OWNER_B)).toMatchObject({
      authorUid: ownerB.uid,
      authorName: ownerB.displayName,
    });
  });
});
