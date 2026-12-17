// PLAN 6.1 (§11 2026-12-16): live positions against the emulators, through the repositories the
// screens will use. The key of the positions comes from Firestore; the publisher writes to
// Realtime Database; switching a driver off renews the key and shuts it out.
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { EMULATOR_HOST, EMULATOR_PROJECT_ID, emulatorPorts } from '../../scripts/lane-ports.mjs';
import { SEED_DISTRIBUTORS, SEED_USERS } from '../../tests/seed/data';
import { seedEmulators } from '../../tests/seed/seed';
import { signInAs } from '../../tests/support/emulated-session';
import { PermissionDeniedError } from '../domain/tenancy/errors';
import { isTrackingKey } from '../domain/tracking/position';
import type { DriverLocation, GpsFix } from '../domain/tracking/position';
import { signOutSession } from './auth-repo';
import { type AppOrderRequest, getOrderContact, placeAppOrder } from './orders-repo';
import {
  clearLocations,
  type Publisher,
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
    await clearLocations(A.id, oldKey);
    expect(await locationsOf(oldKey)).toEqual([]);

    await signInAs(driverA);
    await publisher?.publish(
      { distributorId: A.id, locationsKey: key, trackingKey: null },
      FIX,
      'free',
    );
    await signInAs(ownerA);
    expect((await locationsOf(key)).map((l) => l.driverUid)).toEqual([driverA.uid]);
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
  const appOrder: AppOrderRequest = {
    distributorId: A.id,
    customerUid: customer.uid,
    customerName: customer.displayName,
    customerPhone: customer.phone,
    address: { point: { lat: -12.05, lng: -77.04 }, line: 'Calle Ejemplo 123', reference: null },
    lines: [{ productId: 'p00', saleMode: 'refill', quantity: 2 }],
    promotions: [],
    shownTotalCents: 9600,
  };

  it('an app order carries a key in its contact; the customer follows the driver through it', async () => {
    await signInAs(customer);
    const orderId = await placeAppOrder(appOrder);
    const trackingKey = (await getOrderContact(A.id, orderId))?.trackingKey ?? null;
    expect(isTrackingKey(trackingKey)).toBe(true);

    await publishAsDriverA(trackingKey);
    await signInAs(customer);
    const seen = await firstValue((onChange, onError) =>
      watchOrderTracking(String(trackingKey), onChange, onError),
    );
    expect(seen).toMatchObject({ driverUid: driverA.uid, point: FIX.point, online: true });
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
