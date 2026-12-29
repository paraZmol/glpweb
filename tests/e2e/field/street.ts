// What the field specs share: a street scene (a shop of their own, a driver on an approved
// shift with a customer's order waiting) and the ways of making the connection bad. Nothing
// here touches the seeded Norte. EVERYTHING HERE IS INVENTED.
import type { BrowserContext, Page, TestInfo } from '@playwright/test';
import { expect } from '@playwright/test';
import type { Actor, Actors } from '../support/actors';
import { patchDocument } from '../support/emulator-admin';
import { stubMapServices } from '../support/order-fixtures';
import type { OwnDistributor } from '../support/own-distributor';
import {
  approveShiftOf,
  customerOf,
  h1,
  ownShop,
  sendOrderTo,
  staffOf,
} from '../support/own-shop-orders';

export const OFFLINE_NOW = 'Sin conexión: no se puede marcar todavía';
/** Offline the strip says the screen is an old copy; the screen's own line steps aside. */
export const SEEN_OFFLINE = 'Sin conexión. Mostrando lo último que se guardó.';
/** What a Firestore transaction (batchGet + commit) and a plain write look like on the wire. */
export const FIRESTORE_WRITES =
  /google\.firestore\.v1\.Firestore\/Write\/|documents:(batchGet|commit)/;

export interface StreetScene {
  shop: OwnDistributor;
  orderId: string;
  driver: Actor;
  customer: Actor;
}

/**
 * A pending order and a driver on `/reparto` with his shift approved: nothing taken yet. A
 * `yapePlinPhone` goes in the profile before anyone opens it: without one the delivery takes
 * only cash (PLAN §11, 2026-12-16).
 */
export async function streetScene(
  actors: Actors,
  testInfo: TestInfo,
  { yapePlinPhone }: { yapePlinPhone?: string } = {},
): Promise<StreetScene> {
  const shop = await ownShop(testInfo);
  if (yapePlinPhone) await patchDocument(`distributors/${shop.id}`, { yapePlinPhone });
  await approveShiftOf(shop, 'uno');
  const { actor: customer } = await customerOf(actors, shop, testInfo);
  const orderId = await sendOrderTo(customer.page, shop);
  const driver = await staffOf(actors, shop, 'uno', '/reparto');
  await stubMapServices(driver.page);
  await expect(h1(driver.page, 'Tu reparto.')).toBeVisible();
  return { shop, orderId, driver, customer };
}

/** The 3G of a bad stretch of road (Lighthouse's "Slow 3G": 400 kbit/s, 2 s of latency). */
export async function slowThreeG(context: BrowserContext, page: Page) {
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 2000,
    downloadThroughput: (400 * 1024) / 8,
    uploadThroughput: (400 * 1024) / 8,
  });
  return {
    off: () =>
      cdp.send('Network.emulateNetworkConditions', {
        offline: false,
        latency: 0,
        downloadThroughput: -1,
        uploadThroughput: -1,
      }),
    cdp,
  };
}

/** The next write leaves the phone and the signal is gone for good until `context.unroute`. */
export async function loseSignalOnNextWrite(context: BrowserContext) {
  let isLost = false;
  await context.route(FIRESTORE_WRITES, async (route) => {
    if (!isLost) {
      isLost = true;
      await context.setOffline(true);
    }
    await route.abort('internetdisconnected');
  });
}

/**
 * The next commit reaches the server for real and the signal is gone before the answer gets
 * back: the worst cut, where the screen cannot know whether it was saved.
 */
export async function loseAnswerOfNextCommit(context: BrowserContext) {
  let isCut = false;
  await context.route(FIRESTORE_WRITES, async (route) => {
    const abort = () => route.abort('internetdisconnected').catch(() => undefined);
    if (isCut) return abort();
    if (!route.request().url().includes('commit')) return route.continue().catch(() => undefined);
    isCut = true;
    await route.fetch().catch(() => undefined);
    await context.setOffline(true);
    return abort();
  });
}

export async function restoreSignal(context: BrowserContext) {
  await context.unroute(FIRESTORE_WRITES);
  await context.setOffline(false);
}
