// PLAN 9.1a and 9.2a — attacks on what phase 9 added: the platform list of trials that end soon
// (collection-group query over the control documents, filtered by `status == 'trial'`), and the
// two plan changes of the platform admin (activate from trial or pastDue, mark an active one as
// past due). Each attack is what a modified client could send straight through the SDK. What the
// rules refuse stays here as a regression test; the writes that pass while a distributor operates
// are shown passing first, so each refusal can only come from the plan state.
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
  documentId,
  getDoc,
  getDocs,
  limit,
  or,
  orderBy,
  query,
  type QueryConstraint,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PENDING_LISTINGS_LIMIT, TRIAL_ENDING_DAYS } from '../../src/domain/tenancy/constants';
import {
  ADMIN_UID,
  adjustStock,
  anonymous,
  createEnv,
  CUSTOMER_UID,
  daysFromNow,
  type Db,
  helperDoc,
  helperPath,
  inviteDoc,
  invitePath,
  memberDoc,
  seedDoc,
  seededControlDoc,
  seedWorld,
  signedInAnonymously,
  unverified,
  verified,
  verifiedThrough,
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
  seedDrivers,
  seedOrder,
  shiftOf,
  storedOrder,
} from './order-helpers';
import { newShift, openShift, seedFleet } from './shift-helpers';

let env: RulesTestEnvironment;
const A = WORLD.a.d;
const TRIAL = WORLD.trial.d;
const PAST_DUE = WORLD.pastDue.d;
const EXPIRED = WORLD.expired.d;
const PENDING = WORLD.pending.d;
const SUSPENDED = WORLD.suspended.d;
const PAST = Timestamp.fromDate(new Date('2026-02-01T12:00:00Z'));
const HOUR_MS = 60 * 60 * 1000;
const stamp = { updatedAt: serverTimestamp() };
/** Staff seeded in the past-due distributor besides its owner. */
const PAST_DUE_DISPATCHER = 'dispatcher-past-due';
const PAST_DUE_DRIVER = 'driver-past-due';

const admin = () => verified(env, ADMIN_UID);
const controlPath = (d: string) => `distributors/${d}/private/control`;
const controlOf = (db: Db, d: string) => doc(db, controlPath(d));
const profileOf = (db: Db, d: string) => doc(db, `distributors/${d}`);
const settingsOf = (db: Db, d: string) => doc(db, `distributors/${d}/private/settings`);

/**
 * What `setDistributorStatus` sends: the control document and, when it must change, the public
 * flag, in one batch. `control` may add fields to the control write.
 */
function changePlan(
  db: Db,
  d: string,
  status: string,
  acceptingOrders?: boolean,
  control: Record<string, unknown> = {},
): Promise<void> {
  const batch = writeBatch(db);
  batch.update(controlOf(db, d), { status, ...control, ...stamp });
  if (acceptingOrders !== undefined) {
    batch.update(profileOf(db, d), { acceptingOrders, ...stamp });
  }
  return batch.commit();
}

/** Rewrites the control document of a seeded distributor, the rules off. */
function seedControl(d: string, ownerUid: string, slug: string, change: Record<string, unknown>) {
  return seedDoc(env, controlPath(d), seededControlDoc(ownerUid, { slug, ...change }));
}

beforeAll(async () => {
  env = await createEnv('phase9-plan-status');
});

beforeEach(async () => {
  await env.clearFirestore();
  await seedWorld(env);
  const stamps = { createdAt: PAST, updatedAt: PAST };
  await seedDoc(
    env,
    `distributors/${PAST_DUE}/members/${PAST_DUE_DISPATCHER}`,
    memberDoc(PAST_DUE, PAST_DUE_DISPATCHER, 'dispatcher', stamps),
  );
  await seedDoc(
    env,
    `distributors/${PAST_DUE}/members/${PAST_DUE_DRIVER}`,
    memberDoc(PAST_DUE, PAST_DUE_DRIVER, 'driver', stamps),
  );
});

afterAll(async () => {
  await env.cleanup();
});

// ---------------------------------------------------------------------------------------------
// 1. The list of trials that end soon: only a platform admin, bounded, with the filter it names.
// ---------------------------------------------------------------------------------------------
describe('attack: reading control documents through the trials-ending list (PLAN 9.1a)', () => {
  const controls = (db: Db, ...constraints: QueryConstraint[]) =>
    query(collectionGroup(db, 'private'), ...constraints);
  const onTrial = where('status', '==', 'trial');
  const endingSoon = (): QueryConstraint[] => [
    onTrial,
    where('trialEndsAt', '<=', daysFromNow(TRIAL_ENDING_DAYS)),
    orderBy('trialEndsAt'),
  ];

  it('still lets the admin run the list exactly as the repository asks for it', async () => {
    await assertSucceeds(
      getDocs(controls(admin(), ...endingSoon(), limit(PENDING_LISTINGS_LIMIT))),
    );
  });

  it.each([
    ['an anonymous visitor', () => anonymous(env)],
    ['a customer', () => verified(env, CUSTOMER_UID)],
    ['the owner of an active distributor', () => verified(env, 'owner-a')],
    ['the dispatcher of an active distributor', () => verified(env, 'dispatcher-a')],
    ['the driver of an active distributor', () => verified(env, 'driver-a')],
    [
      'the owner of a distributor on trial, whose own control matches',
      () => verified(env, 'owner-trial'),
    ],
    ['the dispatcher of a past-due distributor', () => verified(env, PAST_DUE_DISPATCHER)],
    ['the driver of an expired trial', () => verified(env, 'driver-expired')],
  ])('blocks %s, with or without the end of trial, at any size', async (_who, connect) => {
    const db = connect();

    await assertFails(getDocs(controls(db, ...endingSoon(), limit(PENDING_LISTINGS_LIMIT))));
    await assertFails(getDocs(controls(db, ...endingSoon(), limit(1))));
    await assertFails(getDocs(controls(db, onTrial, limit(1))));
  });

  it.each([
    ['with an e-mail Google did not verify', () => unverified(env, ADMIN_UID)],
    ['through e-mail and password', () => verifiedThrough(env, ADMIN_UID, 'password')],
    ['through a custom token', () => verifiedThrough(env, ADMIN_UID, 'custom')],
    ['anonymously', () => signedInAnonymously(env, ADMIN_UID)],
  ])('blocks the uid of the admin signed in %s', async (_how, connect) => {
    await assertFails(getDocs(controls(connect(), ...endingSoon(), limit(PENDING_LISTINGS_LIMIT))));
  });

  it('blocks the owner of a trial from naming its own control document in the list', async () => {
    const db = verified(env, 'owner-trial');

    await assertFails(
      getDocs(controls(db, onTrial, where('ownerUid', '==', 'owner-trial'), limit(1))),
    );
    await assertFails(
      getDocs(controls(db, onTrial, where(documentId(), '==', controlPath(TRIAL)), limit(1))),
    );
  });

  it('blocks the owner of a trial from listing its own private collection by status', async () => {
    const own = collection(verified(env, 'owner-trial'), `distributors/${TRIAL}/private`);

    await assertFails(getDocs(query(own, onTrial, limit(1))));
  });

  it.each<[string, () => QueryConstraint[]]>([
    ['the trials above the cap', () => [...endingSoon(), limit(PENDING_LISTINGS_LIMIT + 1)]],
    ['the trials without a limit', () => [onTrial]],
    [
      'trial or active, as a list of values',
      () => [where('status', 'in', ['trial', 'active']), limit(10)],
    ],
    ['every status from trial on', () => [where('status', '>=', 'trial'), limit(10)]],
    ['every status but trial', () => [where('status', '!=', 'trial'), limit(10)]],
    [
      'the trials of one founder only through the founder',
      () => [where('ownerUid', '==', 'owner-trial'), limit(1)],
    ],
    [
      'an end of trial without the status',
      () => [where('trialEndsAt', '<=', daysFromNow(365)), limit(10)],
    ],
  ])('blocks the admin from listing %s', async (_case, constraints) => {
    await assertFails(getDocs(controls(admin(), ...constraints())));
  });

  it('blocks the admin from listing trial or past due as a disjunction', async () => {
    const either = or(onTrial, where('status', '==', 'pastDue'));

    await assertFails(getDocs(query(collectionGroup(admin(), 'private'), either, limit(10))));
  });

  it('never hands a settings or review document to the admin under the trial filter', async () => {
    const found = await getDocs(controls(admin(), onTrial, limit(PENDING_LISTINGS_LIMIT)));

    expect(found.docs.map((snapshot) => snapshot.id).filter((id) => id !== 'control')).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------
// 2. The staff changing its own plan, with the same batch the admin's client sends.
// ---------------------------------------------------------------------------------------------
describe('attack: a distributor changing its own plan without the platform (PLAN 9.2a)', () => {
  it.each([
    ['the owner of a past-due one activates itself', PAST_DUE, 'owner-past-due', 'active', true],
    [
      'the dispatcher of a past-due one activates it',
      PAST_DUE,
      PAST_DUE_DISPATCHER,
      'active',
      true,
    ],
    ['the driver of a past-due one activates it', PAST_DUE, PAST_DUE_DRIVER, 'active', true],
    [
      'the owner of a past-due one puts it back on trial',
      PAST_DUE,
      'owner-past-due',
      'trial',
      false,
    ],
    ['the owner of an expired trial activates it', EXPIRED, 'owner-expired', 'active', true],
    ['the owner of a suspended one activates it', SUSPENDED, 'owner-suspended', 'active', true],
    [
      'the owner of a suspended one goes back to trial',
      SUSPENDED,
      'owner-suspended',
      'trial',
      true,
    ],
    ['the owner of a running trial activates it', TRIAL, 'owner-trial', 'active', true],
    ['the dispatcher of an active one clears a future past due', A, 'dispatcher-a', 'active', true],
  ] as const)('blocks it when %s', async (_case, d, uid, status, flag) => {
    await assertFails(changePlan(verified(env, uid), d, status, flag));
    await assertFails(changePlan(verified(env, uid), d, status));
  });

  it.each([
    ['the owner of an expired trial', EXPIRED, 'owner-expired'],
    ['the owner of a past-due one', PAST_DUE, 'owner-past-due'],
    ['the owner of a running trial', TRIAL, 'owner-trial'],
  ] as const)('blocks %s from moving the end of its trial', async (_who, d, uid) => {
    const db = verified(env, uid);

    await assertFails(updateDoc(controlOf(db, d), { trialEndsAt: daysFromNow(30), ...stamp }));
    await assertFails(changePlan(db, d, 'trial', true, { trialEndsAt: daysFromNow(30) }));
  });

  it('blocks the owner of a past-due one from overwriting its control document whole', async () => {
    const db = verified(env, 'owner-past-due');
    const replaced = seededControlDoc('owner-past-due', {
      slug: WORLD.pastDue.slug,
      status: 'active',
      updatedAt: serverTimestamp(),
    });

    await assertFails(setDoc(controlOf(db, PAST_DUE), replaced));
  });

  it('blocks the owner of a past-due one from deleting its control document', async () => {
    await assertFails(deleteDoc(controlOf(verified(env, 'owner-past-due'), PAST_DUE)));
  });

  it('blocks the owner of a past-due one from changing the plan in its private settings', async () => {
    const db = verified(env, 'owner-past-due');

    await assertFails(updateDoc(settingsOf(db, PAST_DUE), { plan: 'active', ...stamp }));
  });

  it.each([
    ['a past-due one', PAST_DUE, 'owner-past-due'],
    ['a past-due one, from its driver', PAST_DUE, PAST_DUE_DRIVER],
    ['an expired trial', EXPIRED, 'owner-expired'],
  ] as const)('blocks the staff of %s from putting it back in the search', async (_c, d, uid) => {
    await assertFails(
      updateDoc(profileOf(verified(env, uid), d), { acceptingOrders: true, ...stamp }),
    );
  });

  it('leaves the stored plan of a past-due distributor untouched after every attempt', async () => {
    const db = verified(env, 'owner-past-due');
    await assertFails(changePlan(db, PAST_DUE, 'active', true));

    const stored = (await getDoc(controlOf(admin(), PAST_DUE))).data();
    expect(stored?.status).toBe('pastDue');
  });
});

// ---------------------------------------------------------------------------------------------
// 3. The admin's plan changes must leave the public flag saying the truth.
// ---------------------------------------------------------------------------------------------
describe('attack: the admin leaving the search flag against the new plan (PLAN 9.2a)', () => {
  it('lets the admin mark an active one past due only together with unlisting it', async () => {
    await assertFails(changePlan(admin(), A, 'pastDue'));
    await assertFails(changePlan(admin(), A, 'pastDue', true));
    await assertSucceeds(changePlan(admin(), A, 'pastDue', false));

    await assertFails(getDoc(profileOf(anonymous(env), A)));
  });

  it('blocks the admin from listing a past-due one again without activating it', async () => {
    await assertFails(updateDoc(profileOf(admin(), PAST_DUE), { acceptingOrders: true, ...stamp }));
  });

  it('lets the admin activate an approved past-due one only together with listing it', async () => {
    await assertFails(changePlan(admin(), PAST_DUE, 'active'));
    await assertFails(changePlan(admin(), PAST_DUE, 'active', false));
    await assertSucceeds(changePlan(admin(), PAST_DUE, 'active', true));

    await assertSucceeds(getDoc(profileOf(anonymous(env), PAST_DUE)));
  });

  it('blocks the admin from listing, by activating it, a trial whose listing waits', async () => {
    await assertFails(changePlan(admin(), PENDING, 'active', true));
    await assertSucceeds(changePlan(admin(), PENDING, 'active', false));

    await assertFails(getDoc(profileOf(anonymous(env), PENDING)));
  });

  it('lets the admin activate an approved expired trial only together with listing it', async () => {
    await assertFails(changePlan(admin(), EXPIRED, 'active', false));
    await assertSucceeds(changePlan(admin(), EXPIRED, 'active', true));
  });

  it('blocks the admin from bringing back an expired trial as a trial that shows in the search', async () => {
    // Suspended while on trial, and the trial ran out meanwhile.
    await seedControl(SUSPENDED, 'owner-suspended', WORLD.suspended.slug, {
      status: 'suspended',
      trialEndsAt: Timestamp.fromMillis(Date.now() - HOUR_MS),
    });

    await assertFails(changePlan(admin(), SUSPENDED, 'trial', true));
    await assertSucceeds(changePlan(admin(), SUSPENDED, 'trial', false));
    await assertFails(getDoc(profileOf(anonymous(env), SUSPENDED)));
  });

  it('blocks the admin from rewriting an expired trial as a trial to list it again', async () => {
    await assertFails(changePlan(admin(), EXPIRED, 'trial', true));
  });

  it.each([
    ['granting a new trial', 'trial', true, { trialEndsAt: daysFromNow(30) }],
    ['activating with an end of trial moved', 'active', true, { trialEndsAt: daysFromNow(30) }],
  ] as const)(
    'blocks the admin from %s on an expired trial',
    async (_case, status, flag, extra) => {
      await assertFails(changePlan(admin(), EXPIRED, status, flag, extra));
    },
  );
});

// ---------------------------------------------------------------------------------------------
// 4. A past-due distributor, or one whose trial ended, writes no business data. Each write is
//    sent against A, which operates; then A is turned into each read-only state, the public flag
//    left stale on purpose (nobody unlisted it), and the very same write is refused.
// ---------------------------------------------------------------------------------------------
interface BusinessWrite {
  name: string;
  prepare: () => Promise<void>;
  send: () => Promise<void>;
}

const PENDING_ORDER = orderId('pastdue');

const BUSINESS_WRITES: BusinessWrite[] = [
  {
    name: 'a customer places an app order',
    prepare: () => seedCatalog(env, A),
    send: () => placeOrder(verified(env, CUSTOMER_UID), { order: newOrder(CUSTOMER_UID) }),
  },
  {
    name: 'the dispatcher takes a phone order',
    prepare: () => seedCatalog(env, A),
    send: () =>
      placeOrder(verified(env, 'dispatcher-a'), {
        order: phoneOrder('dispatcher-a'),
        byRole: 'dispatcher',
      }),
  },
  {
    name: 'a driver accepts a pending order',
    prepare: async () => {
      await seedCatalog(env, A);
      await seedDrivers(env);
      await seedOrder(env, PENDING_ORDER, storedOrder('pending'));
    },
    send: () =>
      moveOrder(verified(env, 'driver-a'), {
        id: PENDING_ORDER,
        patch: {
          status: 'assigned',
          driverUid: 'driver-a',
          shiftId: shiftOf('driver-a'),
          assignedAt: serverTimestamp(),
        },
        entry: logEntry({
          from: 'pending',
          to: 'assigned',
          byUid: 'driver-a',
          byRole: 'driver',
          driverUid: 'driver-a',
        }),
        shift: shiftOf('driver-a'),
      }),
  },
  {
    name: 'a driver opens its shift',
    prepare: () => seedFleet(env, A),
    send: () => openShift(verified(env, 'driver-a'), { shift: newShift('driver-a') }),
  },
  {
    name: 'the owner changes a price of the catalogue',
    prepare: () => seedCatalog(env, A),
    send: () =>
      updateDoc(doc(verified(env, 'owner-a'), `distributors/${A}/products/p00`), {
        refillPriceCents: 5400,
        ...stamp,
      }),
  },
  {
    name: 'the owner adjusts the plant stock',
    prepare: () => seedFleet(env, A),
    send: () => adjustStock(verified(env, 'owner-a')),
  },
  {
    name: 'the owner edits the delivery radius of its profile',
    prepare: async () => {},
    send: () =>
      updateDoc(profileOf(verified(env, 'owner-a'), A), { coverageRadiusKm: 8, ...stamp }),
  },
  {
    name: 'the owner switches off a driver',
    prepare: async () => {},
    send: () =>
      updateDoc(doc(verified(env, 'owner-a'), `distributors/${A}/members/driver-a`), {
        active: false,
        ...stamp,
      }),
  },
  {
    name: 'the owner invites a driver',
    prepare: async () => {},
    send: () =>
      setDoc(doc(verified(env, 'owner-a'), invitePath(A, 'Invite0000000000009A')), inviteDoc()),
  },
  {
    name: 'the owner adds a helper',
    prepare: async () => {},
    send: () => setDoc(doc(verified(env, 'owner-a'), helperPath(A, 'h05')), helperDoc()),
  },
];

const READ_ONLY_STATES = [
  ['past due', { status: 'pastDue' }],
  ['with its trial over an hour ago', { status: 'trial', trialEndsAt: 'an hour ago' }],
] as const;

function readOnlyControl(state: (typeof READ_ONLY_STATES)[number][1]) {
  const trialEndsAt =
    'trialEndsAt' in state ? Timestamp.fromMillis(Date.now() - HOUR_MS) : WORLD.a.trialEndsAt;
  return { status: state.status, trialEndsAt };
}

describe('attack: business writes of a read-only plan (PLAN 9.2a)', () => {
  it.each(BUSINESS_WRITES.map((write) => [write.name, write] as const))(
    'baseline: %s while A operates',
    async (_name, write) => {
      await write.prepare();
      await assertSucceeds(write.send());
    },
  );

  describe.each(READ_ONLY_STATES)('A %s, still flagged as taking orders', (_state, state) => {
    it.each(BUSINESS_WRITES.map((write) => [write.name, write] as const))(
      'blocks it when %s',
      async (_name, write) => {
        await write.prepare();
        await seedControl(A, 'owner-a', WORLD.a.slug, readOnlyControl(state));

        await assertFails(write.send());
      },
    );
  });
});
