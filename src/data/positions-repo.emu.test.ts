// PLAN 6.1 (§11 2026-12-16): live positions against the emulators, through the repositories the
// screens will use. The key of the positions comes from Firestore; the publisher writes to
// Realtime Database; switching a driver off renews the key and shuts it out.
import {
  initializeTestEnvironment,
  type RulesTestContext,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { get, ref, set } from 'firebase/database';
import { doc, updateDoc } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { EMULATOR_HOST, EMULATOR_PROJECT_ID, emulatorPorts } from '../../scripts/lane-ports.mjs';
import { SEED_DISTRIBUTORS, SEED_ORDER_IDS, SEED_USERS } from '../../tests/seed/data';
import { seedEmulators } from '../../tests/seed/seed';
import { signInAs } from '../../tests/support/emulated-session';
import { clearOrphanedTracking } from '../features/location/live-positions-cleanup';
import { PermissionDeniedError } from '../domain/tenancy/errors';
import { isTrackingKey } from '../domain/tracking/position';
import type { DriverLocation, GpsFix, TrackedPosition } from '../domain/tracking/position';
import type { OrderTracking } from '../domain/tracking/order-tracking';
import { signOutSession } from './auth-repo';
import { changeOrderStatus } from './orders-repo';
import { watchOrderTrackingKey } from './order-tracking-repo';
import { paths } from './paths';
import {
  type Publisher,
  readLocations,
  removeLocations,
  startPublishing,
  watchDistributorLocations,
  watchOrderTracking,
} from './positions-repo';
import type { Unsubscribe } from './live';
import { changeStaffMember } from './staff-repo';
import { ensureLocationsKey, getLocationsKey, renewLocationsKey } from './tracking-keys-repo';

const { a: A } = SEED_DISTRIBUTORS;
const { customer, ownerA, dispatcherA, driverA, driverB } = SEED_USERS;
const FIX: GpsFix = {
  point: { lat: -12.05, lng: -77.04 },
  accuracyMeters: 7,
  headingDegrees: 180,
  speedMetersPerSecond: 5,
};

let env: RulesTestEnvironment;
let publisher: Publisher | null = null;

/** The first value a watcher reports (or its failure), then it stops. */
function firstValue<T>(
  watch: (onChange: (value: T) => void, onError: (error: unknown) => void) => Unsubscribe,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let stop: Unsubscribe | null = null;
    let done = false;
    const finish = () => {
      done = true;
      stop?.();
    };
    stop = watch(
      (value) => {
        finish();
        resolve(value);
      },
      (error) => {
        finish();
        reject(error);
      },
    );
    if (done) stop();
  });
}

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: EMULATOR_PROJECT_ID,
    database: { host: EMULATOR_HOST, port: emulatorPorts().database },
    firestore: { host: EMULATOR_HOST, port: emulatorPorts().firestore },
  });
});

/** Lets the publisher of the last test go; it may belong to a session that is gone. */
async function dropPublisher(): Promise<void> {
  await publisher?.stop().catch(() => undefined);
  publisher = null;
}

beforeEach(async () => {
  await dropPublisher();
  await signOutSession();
  await seedEmulators();
  await env.clearDatabase();
});

afterAll(async () => {
  await dropPublisher();
  await signOutSession();
  await env.cleanup();
});

/** driverA publishes one position at the current key of A and keeps the publisher. */
async function publishAsDriverA(trackingKey: string | null = null): Promise<string> {
  const driver = await signInAs(driverA);
  const locationsKey = await ensureLocationsKey(A.id, driver.uid);
  publisher = await startPublishing(driver.uid);
  const outcome = await publisher.publish(
    { distributorId: A.id, locationsKey, trackingKey },
    FIX,
    trackingKey ? 'busy' : 'free',
  );
  expect(outcome).toBe('published');
  return locationsKey;
}

const locationsOf = (key: string) =>
  firstValue<DriverLocation[]>((onChange, onError) =>
    watchDistributorLocations(A.id, key, onChange, onError),
  );

describe('the positions of a distributor', () => {
  it('a driver creates the key, publishes, and the office sees it', async () => {
    const key = await publishAsDriverA();
    expect(isTrackingKey(key)).toBe(true);

    await signInAs(dispatcherA);
    expect(await getLocationsKey(A.id)).toBe(key);
    const [seen] = await locationsOf(key);
    expect(seen).toMatchObject({
      driverUid: driverA.uid,
      point: FIX.point,
      accuracyMeters: 7,
      headingDegrees: 180,
      state: 'free',
      online: true,
    });
  });

  it('the key is the same for whoever asks second', async () => {
    const key = await publishAsDriverA();
    await signInAs(ownerA);
    expect(await ensureLocationsKey(A.id, ownerA.uid)).toBe(key);
  });

  it('a customer and the staff of another distributor never get the key', async () => {
    await publishAsDriverA();
    for (const identity of [customer, driverB]) {
      const session = await signInAs(identity);
      await expect(getLocationsKey(A.id)).rejects.toBeInstanceOf(PermissionDeniedError);
      await expect(ensureLocationsKey(A.id, session.uid)).rejects.toBeInstanceOf(
        PermissionDeniedError,
      );
    }
  });

  it('after a renewal the driver moves to the new key and the old one is cleared', async () => {
    const oldKey = await publishAsDriverA();
    await signInAs(ownerA);
    const { previous, key } = await renewLocationsKey(A.id, ownerA.uid);
    expect(previous).toBe(oldKey);
    // Still connected: nobody else may remove it; it moves by itself on its next position.
    const left = await readLocations(A.id, oldKey);
    expect(
      await removeLocations(
        A.id,
        oldKey,
        left.map((l) => l.driverUid),
      ),
    ).toBe(0);

    await signInAs(driverA);
    await publisher?.publish(
      { distributorId: A.id, locationsKey: key, trackingKey: null },
      FIX,
      'free',
    );
    await signInAs(ownerA);
    expect((await locationsOf(key)).map((l) => l.driverUid)).toEqual([driverA.uid]);
    expect(await locationsOf(oldKey)).toEqual([]);
  });

  it('a tracking the rules refuse never takes the position of the distributor with it', async () => {
    const key = await publishAsDriverA();
    // The rules want 2 s between two positions of one entry (MIN_PUBLISH_GAP_SECONDS).
    await new Promise((resolve) => setTimeout(resolve, 2100));
    await expect(
      publisher?.publish(
        { distributorId: A.id, locationsKey: key, trackingKey: 'not-a-key' },
        { ...FIX, point: { lat: -12.06, lng: -77.04 } },
        'busy',
      ),
    ).rejects.toBeInstanceOf(PermissionDeniedError);
    await signInAs(dispatcherA);
    const [seen] = await locationsOf(key);
    expect(seen).toMatchObject({ point: { lat: -12.06, lng: -77.04 }, state: 'busy' });
  });

  it('stopping removes the position', async () => {
    const key = await publishAsDriverA();
    await publisher?.stop();
    publisher = null;
    await signInAs(ownerA);
    expect(await locationsOf(key)).toEqual([]);
  });
});

describe('switching a driver off shuts it out of the positions', () => {
  it('renews the key in the same transaction, and the driver no longer reads it', async () => {
    const oldKey = await publishAsDriverA();
    await publisher?.stop();
    publisher = null;

    await signInAs(ownerA);
    const result = await changeStaffMember({
      distributorId: A.id,
      actorUid: ownerA.uid,
      uid: driverA.uid,
      change: { active: false },
    });
    expect(result.previousLocationsKey).toBe(oldKey);
    const newKey = await getLocationsKey(A.id);
    expect(newKey).not.toBe(oldKey);
    expect(isTrackingKey(newKey)).toBe(true);

    await signInAs(driverA);
    await expect(getLocationsKey(A.id)).rejects.toBeInstanceOf(PermissionDeniedError);
  });

  it('returns no key for a change that does not switch anyone off', async () => {
    await signInAs(ownerA);
    const result = await changeStaffMember({
      distributorId: A.id,
      actorUid: ownerA.uid,
      uid: driverA.uid,
      change: { role: 'dispatcher' },
    });
    expect(result.previousLocationsKey).toBeNull();
  });
});

describe('the tracking of an order — PLAN 6 criterion', () => {
  const ORDER = SEED_ORDER_IDS.assignedA;

  /** The seeded order of driverA, made an app order of the customer past the rules. */
  async function makeItTheCustomers(): Promise<void> {
    await env.withSecurityRulesDisabled((context) =>
      updateDoc(doc(context.firestore(), paths.order(A.id, ORDER)), { customerUid: customer.uid }),
    );
  }

  const keyOf = () =>
    firstValue<OrderTracking | null>((onChange, onError) =>
      watchOrderTrackingKey(A.id, ORDER, onChange, onError),
    );

  it('the driver writes the key when it sets out; the customer follows that driver only', async () => {
    await makeItTheCustomers();
    await signInAs(customer);
    expect(await keyOf()).toBeNull();

    await signInAs(driverA);
    await changeOrderStatus({
      distributorId: A.id,
      orderId: ORDER,
      actor: { uid: driverA.uid, role: 'driver' },
      from: 'assigned',
      to: 'onTheWay',
    });
    const tracking = await keyOf();
    expect(tracking).toMatchObject({ driverUid: driverA.uid, customerUid: customer.uid });
    expect(isTrackingKey(tracking?.key)).toBe(true);
    await publishAsDriverA(tracking?.key ?? null);

    await signInAs(customer);
    expect((await keyOf())?.key).toBe(tracking?.key);
    const seen = await firstValue<TrackedPosition | null>((onChange, onError) =>
      watchOrderTracking(
        { trackingKey: String(tracking?.key), driverUid: driverA.uid },
        onChange,
        onError,
      ),
    );
    expect(seen).toMatchObject({ driverUid: driverA.uid, point: FIX.point, online: true });
  });

  it('a phone order gets no key, and the office never reads one', async () => {
    await signInAs(driverA);
    await changeOrderStatus({
      distributorId: A.id,
      orderId: ORDER,
      actor: { uid: driverA.uid, role: 'driver' },
      from: 'assigned',
      to: 'onTheWay',
    });
    expect(await keyOf()).toBeNull();
    await signInAs(dispatcherA);
    await expect(keyOf()).rejects.toBeInstanceOf(PermissionDeniedError);
  });

  it('without its key the customer reaches no position of the distributor', async () => {
    const key = await publishAsDriverA();
    await signInAs(customer);
    await expect(getLocationsKey(A.id)).rejects.toBeInstanceOf(PermissionDeniedError);
    // A key it made up finds nothing.
    expect(await locationsOf('Made0up0Key000000000')).toEqual([]);
    expect(key).not.toBe('Made0up0Key000000000');
  });
});

describe('a tracking left behind (§9, point c)', () => {
  const KEY = 'Left0Behind000000001';
  const where = { key: KEY, driverUid: driverA.uid };
  const entryPath = `orderTracking/${KEY}/${driverA.uid}`;
  const HOUR_MS = 60 * 60 * 1000;
  /** The Realtime Database the app uses (`{project}-default-rtdb`), not the test env's own. */
  const appDatabase = (context: RulesTestContext) =>
    context.database(
      `http://${EMULATOR_HOST}:${emulatorPorts().database}?ns=${EMULATOR_PROJECT_ID}-default-rtdb`,
    );

  /** An entry the driver's app never removed, written `hoursAgo` ago. */
  async function leaveEntry(hoursAgo: number): Promise<void> {
    await env.withSecurityRulesDisabled((context) =>
      set(ref(appDatabase(context), entryPath), {
        lat: FIX.point.lat,
        lng: FIX.point.lng,
        accuracy: FIX.accuracyMeters,
        online: false,
        ts: Date.now() - hoursAgo * HOUR_MS,
      }),
    );
  }

  const entryExists = async () => {
    let exists = false;
    await env.withSecurityRulesDisabled(async (context) => {
      exists = (await get(ref(appDatabase(context), entryPath))).exists();
    });
    return exists;
  };

  it('the customer removes it once the order is off the road and it is orphaned', async () => {
    await leaveEntry(13);
    await signInAs(customer);
    expect(await clearOrphanedTracking({ status: 'delivered' }, where, new Date())).toBe(true);
    expect(await entryExists()).toBe(false);
  });

  it('keeps it while the order is on the road, or while it is not orphaned', async () => {
    await leaveEntry(13);
    await signInAs(customer);
    expect(await clearOrphanedTracking({ status: 'arrived' }, where, new Date())).toBe(false);
    await leaveEntry(1);
    expect(await clearOrphanedTracking({ status: 'cancelled' }, where, new Date())).toBe(false);
    expect(await entryExists()).toBe(true);
  });

  it('finds nothing to remove when the driver removed it', async () => {
    await env.withSecurityRulesDisabled((context) =>
      set(ref(appDatabase(context), entryPath), null),
    );
    await signInAs(customer);
    expect(await clearOrphanedTracking({ status: 'delivered' }, where, new Date())).toBe(false);
  });
});
