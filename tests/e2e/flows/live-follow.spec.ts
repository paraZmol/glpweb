import { expect, type Locator, type Page } from '@playwright/test';
import { runOncePerActorDevices, test } from '../support/actors';
import { writeDocument } from '../support/emulator-admin';
import {
  approveShiftOf,
  carrying,
  customerOf,
  h1,
  ownShop,
  sendOrderTo,
  staffOf,
} from '../support/own-shop-orders';
import { lookAway, makeLookable } from '../support/tab-visibility';
import type { OwnDistributor } from '../support/own-distributor';

test.skip(
  process.env.E2E_EMULATORS !== 'true' || process.env.E2E_ORDERS === 'closed',
  'Needs the seeded emulators with ordering open: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();
test.slow();

// User 2026-12-06: the driver who waits for the office and the customer who follows an order
// learn of each step by themselves, with nothing tapped, and only while their tab is visible.

const button = (within: Page | Locator, name: string | RegExp) =>
  within.getByRole('button', { name });

/** A shift of driver `key` that waits for the office (declared load, nothing approved). */
async function requestShiftOf(shop: OwnDistributor, key: string): Promise<void> {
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

test('the central rejects a waiting shift: the driver, who taps nothing, is told with the reason; a hidden tab learns it on return', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  await requestShiftOf(shop, 'uno');
  await requestShiftOf(shop, 'dos');
  const central = await staffOf(actors, shop, 'central', '/central');
  const one = await staffOf(actors, shop, 'uno', '/reparto');
  const two = await staffOf(actors, shop, 'dos', '/reparto');
  for (const driver of [one, two]) {
    await makeLookable(driver.page);
    await driver.page.goto('/reparto');
    await expect(
      driver.page.getByRole('heading', { name: 'Tu jornada espera aprobación.' }),
    ).toBeVisible();
    await expect(driver.page.getByText(/sin que toques nada/)).toBeVisible();
  }
  await central.page.goto('/central/jornadas');
  const cardOf = (name: string) =>
    central.page.locator('article').filter({ hasText: name }).first();

  // The second driver looks at another tab: it listens to nothing meanwhile.
  await lookAway(two.page, 'hidden');
  for (const key of ['uno', 'dos']) {
    const name = shop.person(key).displayName;
    const card = cardOf(name);
    await card.getByRole('button', { name: 'Rechazar' }).click();
    await button(card, 'Rechazar jornada').click();
    await card.getByLabel('Por qué no sale').fill(`Sin balones para ${name}`);
    await button(card, 'Rechazar jornada').click();
    await expect(central.page.getByText(`Rechazaste la salida de ${name}.`)).toBeVisible();
    // The card keeps its form until the list is read again: the next one starts once it left.
    await expect(card).toHaveCount(0);
  }

  await expect(one.page.getByText('La central no aprobó tu salida. Motivo:')).toBeVisible();
  await expect(
    one.page.getByRole('heading', { name: 'La central no aprobó tu salida.' }),
  ).toBeVisible();
  await two.page.waitForTimeout(2_000);
  await expect(
    two.page.getByRole('heading', { name: 'Tu jornada espera aprobación.' }),
  ).toBeVisible();
  await lookAway(two.page, 'visible');
  await expect(
    two.page.getByRole('heading', { name: 'La central no aprobó tu salida.' }),
  ).toBeVisible();
  expect([central, one, two].flatMap((person) => person.errors)).toEqual([]);
});

test('the customer follows the order by itself while it is not over, and a hidden tab learns the step on return', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  await approveShiftOf(shop, 'uno');
  const { actor: customer } = await customerOf(actors, shop, testInfo);
  const driver = await staffOf(actors, shop, 'uno', '/reparto');
  await makeLookable(customer.page);
  const orderId = await sendOrderTo(customer.page, shop);
  await customer.page.goto(`/pedidos/${orderId}?d=${shop.slug}`);
  await expect(h1(customer.page, 'Pedido enviado.')).toBeVisible();

  const card = driver.page
    .getByRole('region', { name: 'Pedidos por tomar' })
    .locator('article')
    .first();
  await card.getByRole('button', { name: /^Aceptar/ }).click();
  await expect(h1(customer.page, 'Un repartidor tiene tu pedido')).toBeVisible();

  await lookAway(customer.page, 'hidden');
  await button(driver.page, 'Voy en camino').click();
  await expect(carrying(driver.page, 'En camino')).toBeVisible();
  await customer.page.waitForTimeout(2_000);
  await expect(h1(customer.page, 'Un repartidor tiene tu pedido')).toBeVisible();
  await lookAway(customer.page, 'visible');
  await expect(h1(customer.page, 'Tu pedido va en camino')).toBeVisible();
  expect([customer, driver].flatMap((person) => person.errors)).toEqual([]);
});
