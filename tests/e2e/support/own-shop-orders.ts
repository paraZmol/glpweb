// Orders on a distributor that belongs to one test (`ownDistributor`): the customer, the drivers on
// an approved shift and the screens of each person, so several people work the same order
// without touching the seeded Norte that other specs read. EVERYTHING HERE IS INVENTED.
import { expect, type Page, type TestInfo } from '@playwright/test';
import type { SeedUser } from '../../seed/data';
import { type Actor, type Actors, DESKTOP, PHONE } from './actors';
import { createTestAccount, uniqueTag, writeDocument } from './emulator-admin';
import { type OwnDistributor, ownDistributor } from './own-distributor';
import { saveAddress, stubMapServices } from './order-fixtures';
import { signInAs } from './sign-in';

export const ORDER_BUTTON = 'Hacer pedido';
/** The price of one 10 kg refill of the own shops, and what the driver's button shows. */
export const REFILL_CENTS = 5000;
export const TOTAL = 'S/ 50.00';
const PRODUCTS = [
  { id: 'p00', brand: 'Marca Flujo', weightKg: 10, refillPriceCents: REFILL_CENTS },
];

export const orderPath = (shop: OwnDistributor, orderId: string) =>
  `distributors/${shop.id}/orders/${orderId}`;

/** A distributor with a central, a second central and two drivers (no shift yet). */
export function ownShop(testInfo: TestInfo): Promise<OwnDistributor> {
  return ownDistributor(uniqueTag(testInfo), {
    products: PRODUCTS,
    staff: [
      { key: 'central', role: 'dispatcher' },
      { key: 'central2', role: 'dispatcher' },
      { key: 'uno', role: 'driver' },
      { key: 'dos', role: 'driver' },
    ],
  });
}

/** Lets the driver `key` out: an approved shift with six full cylinders. */
export async function approveShiftOf(shop: OwnDistributor, key: string): Promise<string> {
  const driver = shop.person(key);
  const now = new Date();
  const shiftId = `E2eShift${shop.id.replaceAll('-', '')}${key}`.slice(-20);
  await writeDocument(`distributors/${shop.id}/shifts/${shiftId}`, {
    driverUid: driver.uid,
    driverName: driver.displayName,
    status: 'approved',
    vehicle: {
      vehicleId: 'v00',
      kind: 'motorcycle',
      name: 'Moto roja',
      plate: 'FLU-001',
      capacityCylinders: 6,
    },
    helper: null,
    declaredLoad: { p00: 6 },
    approvedLoad: { p00: 6 },
    startOdometerKm: 1000,
    decidedBy: 'central-flow',
    decidedAt: now,
    rejectionNote: null,
    currentOrderId: null,
    createdAt: now,
    updatedAt: now,
  });
  await writeDocument(`distributors/${shop.id}/driverShifts/${driver.uid}`, {
    shiftId,
    updatedAt: now,
  });
  return shiftId;
}

/** A shift of driver `key` that waits for the office (declared load, nothing approved). */
export async function requestShiftOf(shop: OwnDistributor, key: string): Promise<void> {
  const driver = shop.person(key);
  const now = new Date();
  const shiftId = `E2eWait${shop.id.replaceAll('-', '')}${key}`.slice(-20);
  await writeDocument(`distributors/${shop.id}/shifts/${shiftId}`, {
    driverUid: driver.uid,
    driverName: driver.displayName,
    status: 'requested',
    vehicle: {
      vehicleId: 'v00',
      kind: 'motorcycle',
      name: 'Moto roja',
      plate: 'FLU-001',
      capacityCylinders: 6,
    },
    helper: null,
    declaredLoad: { p00: 2 },
    approvedLoad: null,
    startOdometerKm: 1000,
    decidedBy: null,
    decidedAt: null,
    rejectionNote: null,
    currentOrderId: null,
    createdAt: now,
    updatedAt: now,
  });
  await writeDocument(`distributors/${shop.id}/driverShifts/${driver.uid}`, {
    shiftId,
    updatedAt: now,
  });
}

/** A phone of a customer of `shop` with an address on its plant, signed in on `/inicio`. */
export async function customerOf(
  actors: Actors,
  shop: OwnDistributor,
  testInfo: TestInfo,
): Promise<{ actor: Actor; account: SeedUser }> {
  const actor = await actors.open(PHONE);
  await stubMapServices(actor.page);
  const account = await createTestAccount(uniqueTag(testInfo));
  await saveAddress(account, { lat: shop.plant.latitude, lng: shop.plant.longitude });
  await signInAs(actor.page, account, '/inicio');
  return { actor, account };
}

/** The customer fills the form with `cart` and sends it; returns the id of the order. */
export async function sendOrderTo(
  page: Page,
  shop: OwnDistributor,
  cart = 'p00-refill-1',
): Promise<string> {
  await page.goto(`/d/${shop.slug}/pedir?c=${cart}`);
  await expect(page.getByRole('radio', { name: /Casa/ })).toBeChecked();
  const send = page.getByRole('button', { name: ORDER_BUTTON, exact: true });
  await expect(send).toBeEnabled();
  await send.click();
  await expect(page).toHaveURL(/\/pedidos\/[^/?]+\?d=/);
  await expect(page.getByRole('heading', { level: 1, name: 'Pedido enviado.' })).toBeVisible();
  return new URL(page.url()).pathname.split('/').pop() ?? '';
}

/** A person of the staff of `shop`, signed in on its own device and standing on `landsOn`. */
export async function staffOf(
  actors: Actors,
  shop: OwnDistributor,
  key: string,
  landsOn: '/central' | '/reparto',
): Promise<Actor> {
  const actor = await actors.open(landsOn === '/central' ? DESKTOP : PHONE);
  await signInAs(actor.page, shop.person(key), landsOn);
  return actor;
}

/**
 * Waits until the empty list of orders to take of a driver is the server's own: online, the SDK
 * holds back an empty answer from its cache, so this text means the listeners of the order in
 * hand and of the pending ones are up, and an order written from here on reaches the screen
 * live. The emulator can lose a write committed while a listener is still being set up (see
 * `untilListening`). Only for an own distributor: the list of the seeded ones is never empty.
 */
export const untilNoPendingOrders = (driver: Page) =>
  expect(driver.getByText('No hay pedidos por tomar.')).toBeVisible();

// What each person reads.
export const h1 = (page: Page, name: string | RegExp) =>
  page.getByRole('heading', { level: 1, name });
export const pendingCards = (page: Page) =>
  page.getByRole('region', { name: 'Pedidos por tomar' }).locator('article');
export const carrying = (page: Page, step: string) =>
  page.getByText(`Pedido · ${step}`, { exact: true });
export const refresh = (page: Page) => page.getByRole('button', { name: 'Actualizar' }).click();
export const boardRow = (page: Page, text: string) =>
  page.getByRole('button', { name: new RegExp(text) }).first();
