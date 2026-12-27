import { expect, type Page } from '@playwright/test';
import { backdateArrivalAsAdmin } from '../../support/emulator';
import { runOncePerActorDevices, test } from '../support/actors';
import { patchDocument, readDocument } from '../support/emulator-admin';
import { countFirestoreReads, untilListening } from '../support/firestore-reads';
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
// Five people, each loading the app cold.
test.slow();

// PLAN 4.2-4.6, testing-strategy §3 flow 1 on the real screens of everybody: the customer
// orders, the central sees it arrive and assigns it, the driver works it and is paid, and each
// of them reads the others' step without a reload or a tap (the customer's follow-up is live
// while the order is not over, user 2026-12-06).

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const deliverButton = (page: Page) => button(page, `Entregado · ${TOTAL}`);

/**
 * The driver has reached the customer: "Pedido · Llegaste", the payment form is waiting, and the
 * arrival is moved back past the 30 s "Entregado" waits (PLAN 5.4; the countdown has its own test).
 */
async function driveToArrival(page: Page, shopId: string, orderId: string) {
  await button(page, 'Voy en camino').click();
  await expect(carrying(page, 'En camino')).toBeVisible();
  await button(page, 'Llegué').click();
  await expect(carrying(page, 'Llegaste')).toBeVisible();
  await backdateArrivalAsAdmin(shopId, orderId);
}

test('the customer orders, the central sees it arrive and assigns it, the driver delivers with a bill and the customer rates', async ({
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
  await expect(central.page.getByText(/^Actualizado /)).toBeVisible();
  await expect(h1(one.page, 'Tu reparto.')).toBeVisible();
  await expect(h1(two.page, 'Tu reparto.')).toBeVisible();
  await untilNoPendingOrders(one.page);
  await untilNoPendingOrders(two.page);

  // Sent: the central and both drivers see it arrive, nobody reloads.
  const customerReads = await countFirestoreReads(customer.page);
  const orderId = await sendOrderTo(customer.page, shop);
  // The central assigns it a moment later: the customer's screen must already listen.
  await untilListening(customerReads, `/orders/${orderId}`);
  await expect(boardRow(central.page, account.displayName)).toBeVisible();
  await expect(pendingCards(one.page)).toHaveCount(1);
  await expect(pendingCards(two.page)).toHaveCount(1);
  await expect(pendingCards(one.page).first()).toContainText(TOTAL);

  // The central gives it to the first driver: the screen of that driver takes it, the other's
  // list is empty again, and the customer reads that somebody has it.
  await boardRow(central.page, account.displayName).click();
  await button(central.page, 'Asignar repartidor').click();
  await central.page
    .getByRole('radio', { name: new RegExp(shop.person('uno').displayName) })
    .click();
  await button(central.page, 'Asignar pedido').click();
  await expect(central.page.getByText('Asignaste el pedido.')).toBeVisible();
  await expect(carrying(one.page, 'Por salir')).toBeVisible();
  await expect(one.page.getByText('Calle Casa 123')).toBeVisible();
  await expect(pendingCards(two.page)).toHaveCount(0);
  await expect(two.page.getByText('Calle Casa 123')).toHaveCount(0);
  await expect(h1(customer.page, 'Un repartidor tiene tu pedido')).toBeVisible();

  // On the way and arrived: the central follows each step by itself.
  await button(one.page, 'Voy en camino').click();
  await expect(carrying(one.page, 'En camino')).toBeVisible();
  await expect(central.page.getByRole('heading', { level: 2, name: 'En camino 1' })).toBeVisible();
  const log = central.page.getByRole('list', { name: 'Bitácora del pedido' });
  await expect(log).toContainText(`Asignado a ${shop.person('uno').displayName}`);
  await expect(log).toContainText('En camino');
  await expect(h1(customer.page, 'Tu pedido va en camino')).toBeVisible();
  await button(one.page, 'Llegué').click();
  await expect(carrying(one.page, 'Llegaste')).toBeVisible();
  await backdateArrivalAsAdmin(shop.id, orderId);
  await expect(central.page.getByRole('heading', { level: 2, name: 'Llegó 1' })).toBeVisible();
  await expect(h1(customer.page, 'Tu repartidor llegó')).toBeVisible();

  // Cash with a bill: the change is told, the order closes for everyone.
  await expect(deliverButton(one.page)).toBeDisabled();
  await one.page.getByRole('radio', { name: 'Efectivo' }).click();
  await one.page.getByLabel('¿Con cuánto pagó?').fill('100');
  await expect(one.page.getByText('Vuelto: S/ 50.00')).toBeVisible();
  await deliverButton(one.page).click();
  await expect(carrying(one.page, 'Llegaste')).toHaveCount(0);
  await expect(h1(customer.page, 'Entregado.')).toBeVisible();
  await customer.page.getByRole('radio', { name: '4 estrellas' }).click();
  await customer.page.getByRole('button', { name: 'Enviar calificación' }).click();
  await expect(customer.page.getByText('Gracias por calificar.').first()).toBeVisible();

  // The central reads the end on the order it has open, and the database says the same.
  await expect(central.page.getByText('Este pedido ya no está en curso.')).toBeVisible();
  expect(await readDocument(orderPath(shop, orderId))).toMatchObject({
    status: 'delivered',
    driverUid: shop.person('uno').uid,
    payment: { method: 'cash', amountCents: 5000, paidWithCents: 10_000, changeCents: 5000 },
  });
  // The rating of the delivery lives apart, naming the driver (user, 2026-12-13).
  expect(await readDocument(`distributors/${shop.id}/ratings/${orderId}`)).toMatchObject({
    driverUid: shop.person('uno').uid,
    score: 4,
  });
  // The shift keeps naming the last order it was given; delivering frees the driver without
  // writing it (PLAN 4.5), so the next order is taken by the same driver (second test).
  expect(
    await readDocument(
      `distributors/${shop.id}/shifts/${(await readDocument(orderPath(shop, orderId)))?.shiftId}`,
    ),
  ).toMatchObject({ currentOrderId: orderId });
  expect([customer, central, one, two].flatMap((person) => person.errors)).toEqual([]);
});

test('the driver takes orders from the list and delivers one paid by Yape and the next with exact cash', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  // Yape needs the distributor's own number (PLAN §11, 2026-12-16): set before anyone opens it.
  await patchDocument(`distributors/${shop.id}`, { yapePlinPhone: '900000096' });
  await approveShiftOf(shop, 'uno');
  const { actor: customer } = await customerOf(actors, shop, testInfo);
  const central = await staffOf(actors, shop, 'central', '/central');
  const driver = await staffOf(actors, shop, 'uno', '/reparto');
  await central.page.goto('/central/pedidos');
  await expect(central.page.getByText(/^Actualizado /)).toBeVisible();

  await untilNoPendingOrders(driver.page);

  // Yape: the driver reads the distributor's number; nothing asks an amount.
  const first = await sendOrderTo(customer.page, shop);
  await expect(pendingCards(driver.page)).toHaveCount(1);
  await pendingCards(driver.page)
    .first()
    .getByRole('button', { name: /^Aceptar/ })
    .click();
  await expect(carrying(driver.page, 'Por salir')).toBeVisible();
  await driveToArrival(driver.page, shop.id, first);
  await driver.page.getByRole('radio', { name: 'Yape' }).click();
  // avisos-pedidos §9.2: the number to check the payment arrived.
  await expect(driver.page.getByText(/Yape o Plin al 900 000 096/)).toBeVisible();
  await expect(driver.page.getByLabel('¿Con cuánto pagó?')).toHaveCount(0);
  await deliverButton(driver.page).click();
  await expect(carrying(driver.page, 'Llegaste')).toHaveCount(0);
  await expect(h1(customer.page, 'Entregado.')).toBeVisible();
  expect(await readDocument(orderPath(shop, first))).toMatchObject({
    status: 'delivered',
    payment: { method: 'yape', amountCents: 5000 },
  });

  // The same customer orders again: exact cash ("Justo") closes it. The pending list of the
  // driver listens again from here.
  await untilNoPendingOrders(driver.page);
  const second = await sendOrderTo(customer.page, shop);
  expect(second).not.toBe(first);
  await expect(pendingCards(driver.page)).toHaveCount(1);
  await pendingCards(driver.page)
    .first()
    .getByRole('button', { name: /^Aceptar/ })
    .click();
  await driveToArrival(driver.page, shop.id, second);
  await driver.page.getByRole('radio', { name: 'Efectivo' }).click();
  await driver.page.getByRole('button', { name: 'Justo' }).click();
  await expect(driver.page.getByText('Vuelto: S/ 0.00')).toBeVisible();
  await deliverButton(driver.page).click();
  await expect(carrying(driver.page, 'Llegaste')).toHaveCount(0);
  expect(await readDocument(orderPath(shop, second))).toMatchObject({
    status: 'delivered',
    payment: { method: 'cash', amountCents: 5000, paidWithCents: 5000, changeCents: 0 },
  });
  expect([customer, central, driver].flatMap((person) => person.errors)).toEqual([]);
});
