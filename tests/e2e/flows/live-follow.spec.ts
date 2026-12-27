import { expect, type Locator, type Page } from '@playwright/test';
import { runOncePerActorDevices, test } from '../support/actors';
import { readDocument } from '../support/emulator-admin';
import { countFirestoreReads, untilListening } from '../support/firestore-reads';
import {
  approveShiftOf,
  carrying,
  customerOf,
  h1,
  ownShop,
  requestShiftOf,
  sendOrderTo,
  staffOf,
  untilNoPendingOrders,
} from '../support/own-shop-orders';
import { lookAway, makeLookable } from '../support/tab-visibility';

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

test('the central rejects a waiting shift: the driver, who taps nothing, is told with the reason; a hidden tab learns it on return', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  await requestShiftOf(shop, 'uno');
  await requestShiftOf(shop, 'dos');
  const central = await staffOf(actors, shop, 'central', '/central');
  const one = await staffOf(actors, shop, 'uno', '/reparto');
  const two = await staffOf(actors, shop, 'dos', '/reparto');
  const oneReads = await countFirestoreReads(one.page);
  for (const driver of [one, two]) {
    await makeLookable(driver.page);
    await driver.page.goto('/reparto');
    await expect(
      driver.page.getByRole('heading', { name: 'Tu jornada espera aprobación.' }),
    ).toBeVisible();
    await expect(driver.page.getByText(/sin que toques nada/)).toBeVisible();
  }
  // The first one stays visible: it must be listening before the central answers (see
  // `untilListening`). The second one listens again on return, after the answer.
  const pointer = await readDocument(
    `distributors/${shop.id}/driverShifts/${shop.person('uno').uid}`,
  );
  await untilListening(oneReads, `/shifts/${String(pointer?.shiftId)}`);
  await central.page.goto('/central/jornadas');
  const cardOf = (name: string) =>
    central.page.locator('article').filter({ hasText: name }).first();

  // The second driver looks at another tab: it listens to nothing meanwhile.
  await lookAway(two.page, 'hidden');
  // The first driver's notice is a toast of about 4 s: it is watched from the click, not after
  // the second rejection, which can take longer than the toast lives.
  let oneTold: Promise<unknown> = Promise.resolve(null);
  for (const key of ['uno', 'dos']) {
    const name = shop.person(key).displayName;
    const card = cardOf(name);
    await card.getByRole('button', { name: 'Rechazar' }).click();
    await button(card, 'Rechazar jornada').click();
    await card.getByLabel('Por qué no sale').fill(`Sin balones para ${name}`);
    if (key === 'uno') {
      oneTold = expect(one.page.getByText('La central no aprobó tu salida. Motivo:'))
        .toBeVisible()
        .then(
          () => null,
          (error: unknown) => error,
        );
    }
    await button(card, 'Rechazar jornada').click();
    await expect(central.page.getByText(`Rechazaste la salida de ${name}.`)).toBeVisible();
    // The card keeps its form until the list is read again: the next one starts once it left.
    await expect(card).toHaveCount(0);
  }

  const notSeen = await oneTold;
  if (notSeen) throw notSeen;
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
  await untilNoPendingOrders(driver.page);
  const customerReads = await countFirestoreReads(customer.page);
  const orderId = await sendOrderTo(customer.page, shop);
  await customer.page.goto(`/pedidos/${orderId}?d=${shop.slug}`);
  await expect(h1(customer.page, 'Pedido enviado.')).toBeVisible();
  // The driver accepts at once: the screen just opened must already listen to the order.
  await untilListening(customerReads, `/orders/${orderId}`);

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
