// A driver on an approved shift of Norte and a customer with an order sent, for the checks that
// look at the screens of the driver in each state of an order (axe, captures).
// EVERYTHING HERE IS INVENTED.
import type { TestInfo } from '@playwright/test';
import type { Actor, Actors } from './actors';
import { PHONE } from './actors';
import { sendOrder, signInNewCustomer } from './customer-order';
import { uniqueTag } from './emulator-admin';
import { countFirestoreReads, type FirestoreReads, untilListening } from './firestore-reads';
import { createTestDriver, signInStaff, staffActions } from './staff-actions';

export interface DriverWorld {
  driver: Actor;
  /** The listeners of the driver's page, for `untilListening` after it opens another screen. */
  driverReads: FirestoreReads;
  customer: Actor;
  orderId: string;
  /** The driver's approved shift. */
  shiftId: string;
  /** What the driver does through the repository, to put the order in the state to look at. */
  actions: ReturnType<typeof staffActions>;
}

/** The order is pending; the driver is on its list. Use `actions` to move it on. */
export async function driverWorld(actors: Actors, testInfo: TestInfo): Promise<DriverWorld> {
  const { account, shiftId } = await createTestDriver(uniqueTag(testInfo), { p00: 6 });
  const driver = await actors.open(PHONE);
  const driverReads = await countFirestoreReads(driver.page);
  await signInStaff(driver.page, account);
  // Before anybody else writes: the shift, the order in hand and the pending ones are listened to
  // (the emulator can lose a write committed while a listener starts, see `untilListening`).
  await untilListening(driverReads, `/shifts/${shiftId}`);
  await untilListening(driverReads, '"onTheWay"');
  await untilListening(driverReads, '"pending"');
  const customer = await actors.open(PHONE);
  await signInNewCustomer(customer.page, testInfo);
  const orderId = await sendOrder(customer.page);
  return {
    driver,
    driverReads,
    customer,
    orderId,
    shiftId,
    actions: staffActions(driver.page, { uid: account.uid, role: 'driver' }),
  };
}
