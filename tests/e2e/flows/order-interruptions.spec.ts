import { expect, type Page } from '@playwright/test';
import { backdateArrivalAsAdmin } from '../../support/emulator';
import { runOncePerActorDevices, test } from '../support/actors';
import { placePin } from '../support/central-pin';
import { findDocumentId, readDocument } from '../support/emulator-admin';
import { countFirestoreReads, untilListening } from '../support/firestore-reads';
import { stubMapServices } from '../support/order-fixtures';
import {
  approveShiftOf,
  boardRow,
  carrying,
  customerOf,
  h1,
  orderPath,
  ownShop,
  pendingCards,
  sendOrderTo,
  staffOf,
  TOTAL,
  untilNoPendingOrders,
} from '../support/own-shop-orders';

test.skip(
  process.env.E2E_EMULATORS !== 'true' || process.env.E2E_ORDERS === 'closed',
  'Needs the seeded emulators with ordering open: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();
// Four or five people, each loading the app cold.
test.slow();

// PLAN 4.2-4.5, testing-strategy §3 flows 1-3 and 5: what each person sees when somebody else
// interrupts the order (cancels it, takes it away, hands it on) on the real screens, with no
// reload on the side of the office and the driver.

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const board = (page: Page) => page.getByText(/^Actualizado /);
const LOST = 'Este pedido ya no es tuyo: la central lo cambió.';
const CLOSED = 'Este pedido ya no está en curso.';
const INFORMED = 'Ya le avisé a la persona que sus datos se anotan.';

/** The customer asks to cancel and confirms; both questions are the screen's own. */
async function customerCancels(page: Page) {
  await button(page, 'Cancelar pedido').click();
  await page
    .getByRole('group', { name: '¿Cancelar este pedido? No tiene costo.' })
    .getByRole('button', { name: 'Cancelar pedido' })
    .click();
}

test('the customer cancels before anybody takes it: the central and the drivers see it go without reloading', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  await approveShiftOf(shop, 'uno');
  const { actor: customer, account } = await customerOf(actors, shop, testInfo);
  const central = await staffOf(actors, shop, 'central', '/central');
  const driver = await staffOf(actors, shop, 'uno', '/reparto');
  await central.page.goto('/central/pedidos');
  await expect(board(central.page)).toBeVisible();
  await untilNoPendingOrders(driver.page);
  const orderId = await sendOrderTo(customer.page, shop);
  await expect(pendingCards(driver.page)).toHaveCount(1);
  await boardRow(central.page, account.displayName).click();
  await expect(button(central.page, 'Asignar repartidor')).toBeVisible();

  await customerCancels(customer.page);

  await expect(h1(customer.page, 'Pedido cancelado')).toBeVisible();
  await expect(customer.page.getByText('Cancelaste tu pedido.').first()).toBeVisible();
  await expect(central.page.getByText(CLOSED)).toBeVisible();
  await expect(button(central.page, 'Asignar repartidor')).toHaveCount(0);
  await expect(pendingCards(driver.page)).toHaveCount(0);
  expect(await readDocument(orderPath(shop, orderId))).toMatchObject({
    status: 'cancelled',
    cancellation: { reason: 'customerRequest' },
  });
  expect([customer, central, driver].flatMap((person) => person.errors)).toEqual([]);
});

test('the central cancels with the driver on the way: it warns first, the driver is told by itself and the customer reads why', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  await approveShiftOf(shop, 'uno');
  const { actor: customer, account } = await customerOf(actors, shop, testInfo);
  const central = await staffOf(actors, shop, 'central', '/central');
  const driver = await staffOf(actors, shop, 'uno', '/reparto');
  await central.page.goto('/central/pedidos');
  await expect(board(central.page)).toBeVisible();
  await untilNoPendingOrders(driver.page);
  const customerReads = await countFirestoreReads(customer.page);
  const orderId = await sendOrderTo(customer.page, shop);
  // The driver accepts at once: the customer's screen must already listen to its order.
  await untilListening(customerReads, `/orders/${orderId}`);
  await expect(pendingCards(driver.page)).toHaveCount(1);
  await pendingCards(driver.page)
    .first()
    .getByRole('button', { name: /^Aceptar/ })
    .click();
  await button(driver.page, 'Voy en camino').click();
  await expect(carrying(driver.page, 'En camino')).toBeVisible();
  await expect(h1(customer.page, 'Tu pedido va en camino')).toBeVisible();
  // Nobody can cancel it from the customer's side any more.
  await expect(button(customer.page, 'Cancelar pedido')).toHaveCount(0);

  await boardRow(central.page, account.displayName).click();
  await button(central.page, 'Cancelar pedido').click();
  await expect(
    central.page.getByText(`Va con ${shop.person('uno').displayName}. Llama antes de cancelar.`),
  ).toBeVisible();
  await central.page.getByRole('radio', { name: 'Sin stock' }).click();
  await button(central.page, 'Cancelar pedido').click();
  await central.page
    .getByRole('group', { name: /¿Cancelar este pedido\?/ })
    .getByRole('button', { name: 'Cancelar pedido' })
    .click();
  await expect(central.page.getByText(/^Cancelaste #/)).toBeVisible();

  // The driver, who did nothing, reads it and loses the address; the way out is the list.
  await expect(driver.page.getByText(LOST)).toBeVisible();
  await expect(driver.page.getByText('Calle Casa 123')).toHaveCount(0);
  await expect(button(driver.page, 'Llegué')).toHaveCount(0);
  await expect(h1(customer.page, 'Pedido cancelado')).toBeVisible();
  await expect(
    customer.page.getByText(
      `${shop.name} canceló tu pedido. Motivo: No tenía el producto disponible`,
    ),
  ).toBeVisible();
  expect(await readDocument(orderPath(shop, orderId))).toMatchObject({
    status: 'cancelled',
    driverUid: shop.person('uno').uid,
    cancellation: { reason: 'outOfStock' },
  });
  await button(driver.page, 'Volver a los pendientes').click();
  await expect(carrying(driver.page, 'En camino')).toHaveCount(0);
  // Free again: the next order of the customer is taken by the same driver. The pending list
  // listens again from here.
  await untilNoPendingOrders(driver.page);
  const next = await sendOrderTo(customer.page, shop);
  await expect(pendingCards(driver.page)).toHaveCount(1);
  await pendingCards(driver.page)
    .first()
    .getByRole('button', { name: /^Aceptar/ })
    .click();
  await expect(carrying(driver.page, 'Por salir')).toBeVisible();
  expect(await readDocument(orderPath(shop, next))).toMatchObject({
    driverUid: shop.person('uno').uid,
  });
  expect([customer, central, driver].flatMap((person) => person.errors)).toEqual([]);
});

test('the central takes an order from a driver and gives it to another: the first loses it and its contact, the second receives it by itself', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  await approveShiftOf(shop, 'uno');
  await approveShiftOf(shop, 'dos');
  const { actor: customer, account } = await customerOf(actors, shop, testInfo);
  const central = await staffOf(actors, shop, 'central', '/central');
  const one = await staffOf(actors, shop, 'uno', '/reparto');
  const two = await staffOf(actors, shop, 'dos', '/reparto');
  await central.page.goto('/central/pedidos');
  await expect(board(central.page)).toBeVisible();
  await untilNoPendingOrders(one.page);
  await untilNoPendingOrders(two.page);
  const orderId = await sendOrderTo(customer.page, shop);
  await expect(pendingCards(two.page)).toHaveCount(1);
  await pendingCards(one.page)
    .first()
    .getByRole('button', { name: /^Aceptar/ })
    .click();
  await expect(carrying(one.page, 'Por salir')).toBeVisible();
  await expect(one.page.getByText('Calle Casa 123')).toBeVisible();
  await expect(pendingCards(two.page)).toHaveCount(0);

  await boardRow(central.page, account.displayName).click();
  await button(central.page, 'Pasar a otra persona').click();
  await expect(
    central.page.getByText(`Se lo quitas a ${shop.person('uno').displayName}.`),
  ).toBeVisible();
  await central.page
    .getByRole('radio', { name: new RegExp(shop.person('dos').displayName) })
    .click();
  await central.page.getByLabel('Por qué lo cambias').fill('Le queda más cerca');
  await button(central.page, 'Pasar el pedido').click();
  await expect(central.page.getByText('Pasaste el pedido a otra persona.')).toBeVisible();

  await expect(one.page.getByText(LOST)).toBeVisible();
  await expect(one.page.getByText('Calle Casa 123')).toHaveCount(0);
  await expect(one.page.getByText(account.displayName, { exact: true })).toHaveCount(0);
  await expect(carrying(two.page, 'Por salir')).toBeVisible();
  await expect(two.page.getByText('Calle Casa 123')).toBeVisible();
  await expect(two.page.getByText(account.displayName, { exact: true })).toBeVisible();
  await expect(h1(customer.page, 'Un repartidor tiene tu pedido')).toBeVisible();
  expect(await readDocument(orderPath(shop, orderId))).toMatchObject({
    status: 'assigned',
    driverUid: shop.person('dos').uid,
  });

  // The first one is free to take another order; the second finishes this one.
  await button(one.page, 'Volver a los pendientes').click();
  await expect(carrying(one.page, 'Por salir')).toHaveCount(0);
  await expect(button(two.page, 'Voy en camino')).toBeEnabled();
  expect([customer, central, one, two].flatMap((person) => person.errors)).toEqual([]);
});

test('a phone order warned and pinned by the central is taken from the list by a driver, delivered and seen closed', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  await approveShiftOf(shop, 'uno');
  const central = await staffOf(actors, shop, 'central', '/central');
  const driver = await staffOf(actors, shop, 'uno', '/reparto');
  await stubMapServices(central.page);
  await central.page.goto('/central/pedidos');
  await expect(board(central.page)).toBeVisible();
  await expect(h1(driver.page, 'Tu reparto.')).toBeVisible();
  // Loaded board, so the order below has to arrive live.
  await expect(driver.page.getByText('No hay pedidos por tomar.')).toBeVisible();

  await central.page.getByRole('button', { name: 'Pedido por teléfono', exact: true }).click();
  await central.page.getByLabel('Nombre de quien llama').fill('Z. Teléfono Flujo');
  await central.page.getByLabel('Celular').fill('900 000 072');
  await central.page.getByLabel('Dirección', { exact: true }).fill('Jr. Teléfono 45');
  await central.page.getByLabel('Referencia (opcional)').fill('Puerta azul');
  await button(central.page, 'Agregar Balón 10 kg Marca Flujo, recarga').click();
  // The pin is the plant of the shop: the coordinates are typed, no map involved.
  await placePin(central.page, `${shop.plant.latitude}, ${shop.plant.longitude}`);
  await button(central.page, 'Registrar pedido').click();
  await expect(central.page.getByLabel(INFORMED)).toBeFocused();
  await central.page.getByLabel(INFORMED).check();
  await button(central.page, 'Registrar pedido').click();
  await expect(central.page.getByText(/^Registraste el pedido #/)).toBeVisible();

  // The driver sees it appear without a single personal datum, takes it and gets the contact.
  await expect(pendingCards(driver.page)).toHaveCount(1);
  await expect(pendingCards(driver.page).first()).toContainText(TOTAL);
  await expect(driver.page.getByText('Z. Teléfono Flujo')).toHaveCount(0);
  await expect(driver.page.getByText('Jr. Teléfono 45')).toHaveCount(0);
  await pendingCards(driver.page)
    .first()
    .getByRole('button', { name: /^Aceptar/ })
    .click();
  await expect(carrying(driver.page, 'Por salir')).toBeVisible();
  await expect(driver.page.getByText('Jr. Teléfono 45')).toBeVisible();
  await expect(driver.page.getByText('Puerta azul')).toBeVisible();
  await expect(driver.page.getByText('Z. Teléfono Flujo', { exact: true })).toBeVisible();
  await expect(
    central.page.getByRole('heading', { level: 2, name: 'Con repartidor 1' }),
  ).toBeVisible();

  await button(driver.page, 'Voy en camino').click();
  await expect(carrying(driver.page, 'En camino')).toBeVisible();
  await button(driver.page, 'Llegué').click();
  await expect(carrying(driver.page, 'Llegaste')).toBeVisible();
  // PLAN 5.4: "Entregado" waits 30 s after arriving; the countdown has its own test.
  const phoneOrderId = await findDocumentId(`distributors/${shop.id}/orders`, 'status', 'arrived');
  await backdateArrivalAsAdmin(shop.id, phoneOrderId ?? '');
  await driver.page.getByRole('radio', { name: 'Efectivo' }).click();
  await driver.page.getByRole('button', { name: 'Justo' }).click();
  await button(driver.page, `Entregado · ${TOTAL}`).click();
  await expect(carrying(driver.page, 'Llegaste')).toHaveCount(0);
  await expect(central.page.getByText(CLOSED)).toBeVisible();
  expect([central, driver].flatMap((person) => person.errors)).toEqual([]);
});

test('nobody of another distributor sees the order, its customer or its address on the board', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  const { actor: customer, account } = await customerOf(actors, shop, testInfo);
  const foreign = await actors.openSeed('dispatcherB');
  await foreign.page.goto('/central/pedidos');
  await expect(board(foreign.page)).toBeVisible();
  const orderId = await sendOrderTo(customer.page, shop);
  const own = await staffOf(actors, shop, 'central', '/central');
  await own.page.goto('/central/pedidos');
  await expect(boardRow(own.page, account.displayName)).toBeVisible();

  // The other central had its board open the whole time: nothing came to it.
  await expect(foreign.page.getByText(account.displayName)).toHaveCount(0);
  await expect(foreign.page.getByText(orderId.slice(0, 4).toUpperCase())).toHaveCount(0);
  await foreign.page.reload();
  await expect(board(foreign.page)).toBeVisible();
  await expect(foreign.page.getByText(account.displayName)).toHaveCount(0);
  expect([customer, foreign, own].flatMap((person) => person.errors)).toEqual([]);
});
