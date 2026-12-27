import { expect } from '@playwright/test';
import { runOncePerActorDevices, test } from '../support/actors';
import { readDocument } from '../support/emulator-admin';
import { countFirestoreReads, untilListening } from '../support/firestore-reads';
import { type Noticed, noticedBy, spyNotices, touchScreen } from '../support/notice-spy';
import {
  approveShiftOf,
  boardRow,
  carrying,
  customerOf,
  h1,
  ownShop,
  pendingCards,
  requestShiftOf,
  sendOrderTo,
  staffOf,
} from '../support/own-shop-orders';
import { explainFailure, watchConsole } from '../support/screen-diagnosis';
import { lookAway, makeLookable } from '../support/tab-visibility';

test.skip(
  process.env.E2E_EMULATORS !== 'true' || process.env.E2E_ORDERS === 'closed',
  'Needs the seeded emulators with ordering open: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();
test.slow();

// PLAN 7.4: with the app open, whoever waits for something hears it, feels it and reads it once.

const once = (...toasts: string[]): Noticed => ({ vibrations: 1, notes: 2, toasts });
const nothing: Noticed = { vibrations: 0, notes: 0, toasts: [] };
const ASSIGNED = 'La central te asignó un pedido.';
const NEW_ORDER = 'Entró un pedido nuevo.';

test('orders that come one after the other share one notice instead of piling up', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  await approveShiftOf(shop, 'uno');
  const customers = await Promise.all([0, 1].map(() => customerOf(actors, shop, testInfo)));
  const { page } = await staffOf(actors, shop, 'uno', '/reparto');
  await expect(page.getByText('No hay pedidos por tomar.')).toBeVisible();

  await Promise.all(customers.map(({ actor }) => sendOrderTo(actor.page, shop)));
  await expect(pendingCards(page)).toHaveCount(2);

  await expect(page.locator('[data-sonner-toast]')).toHaveCount(1);
});

test('a new order tells the free driver once; reloading tells nothing, also of an order that came meanwhile', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  await approveShiftOf(shop, 'uno');
  const { actor: first } = await customerOf(actors, shop, testInfo);
  const { actor: second } = await customerOf(actors, shop, testInfo);
  const { actor: third } = await customerOf(actors, shop, testInfo);
  const driver = await staffOf(actors, shop, 'uno', '/reparto');
  const { page } = driver;
  await makeLookable(page);
  await spyNotices(page);
  const consoleLines = watchConsole(page);
  await page.goto('/reparto');
  await expect(page.getByText('No hay pedidos por tomar.')).toBeVisible();
  await touchScreen(page);

  await sendOrderTo(first.page, shop);
  await expect(page.getByText(NEW_ORDER)).toBeVisible();
  await expect(pendingCards(page)).toHaveCount(1);
  expect(await noticedBy(page)).toEqual(once(NEW_ORDER));

  // The device still keeps the list with one order: the second one comes with the server's answer.
  await lookAway(page, 'hidden');
  await sendOrderTo(second.page, shop);
  // Failed once on GitHub only (2026-12-21: no card at all after the reload) and never here, even
  // with a slowed browser: if it happens again, the error says what the screen and the console
  // showed instead of the list.
  await page.reload();
  await expect(pendingCards(page)).toHaveCount(2).catch(explainFailure(page, consoleLines));
  await touchScreen(page);
  expect(await noticedBy(page)).toEqual(nothing);

  // What arrives with the tab hidden is told once, on return; the two from before, never.
  await lookAway(page, 'hidden');
  await sendOrderTo(third.page, shop);
  await lookAway(page, 'visible');
  await expect(page.getByText(NEW_ORDER)).toBeVisible();
  await expect(pendingCards(page)).toHaveCount(3);
  expect(await noticedBy(page)).toEqual(once(NEW_ORDER));
  expect([driver, first, second, third].flatMap((person) => person.errors)).toEqual([]);
});

test('the central hears the new order and the customer hears that a driver took it, not its own order', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  await approveShiftOf(shop, 'uno');
  const { actor: customer } = await customerOf(actors, shop, testInfo);
  const central = await staffOf(actors, shop, 'central', '/central');
  const driver = await staffOf(actors, shop, 'uno', '/reparto');
  await spyNotices(central.page);
  await spyNotices(customer.page);
  await spyNotices(driver.page);
  await driver.page.goto('/reparto');
  await expect(driver.page.getByText('No hay pedidos por tomar.')).toBeVisible();
  await central.page.goto('/central/pedidos');
  await expect(central.page.getByText(/^Actualizado /)).toBeVisible();
  await touchScreen(central.page);

  const customerReads = await countFirestoreReads(customer.page);
  const orderId = await sendOrderTo(customer.page, shop);
  // The driver accepts at once and nothing else writes the order: the customer must listen.
  await untilListening(customerReads, `/orders/${orderId}`);
  await expect(central.page.getByText(NEW_ORDER)).toBeVisible();
  expect(await noticedBy(central.page)).toEqual(once(NEW_ORDER));
  await touchScreen(customer.page);
  expect(await noticedBy(customer.page)).toEqual(nothing);

  await pendingCards(driver.page)
    .first()
    .getByRole('button', { name: /^Aceptar/ })
    .click();
  await expect(h1(customer.page, 'Un repartidor tiene tu pedido')).toBeVisible();
  await expect.poll(() => noticedBy(customer.page)).toEqual(once());
  // The driver took it by its own hand: the central assigned nothing.
  const ownHand = 'Es tuyo. Ya ves la dirección y el contacto.';
  await expect(driver.page.getByText(ownHand)).toBeVisible();
  expect((await noticedBy(driver.page)).toasts).toEqual([NEW_ORDER, ownHand]);
  expect(await noticedBy(central.page)).toEqual(once(NEW_ORDER));
  expect([central, customer, driver].flatMap((person) => person.errors)).toEqual([]);
});

test('the driver hears the order the central gives it, not again on reload, and that it was taken away', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  await approveShiftOf(shop, 'uno');
  const { actor: customer, account } = await customerOf(actors, shop, testInfo);
  const central = await staffOf(actors, shop, 'central', '/central');
  await central.page.goto('/central/pedidos');
  await expect(central.page.getByText(/^Actualizado /)).toBeVisible();
  await sendOrderTo(customer.page, shop);
  // The driver opens its list with the order already there: only the assignment is news.
  const { page, errors } = await staffOf(actors, shop, 'uno', '/reparto');
  await spyNotices(page);
  const driverReads = await countFirestoreReads(page);
  await page.goto('/reparto');
  await expect(pendingCards(page)).toHaveCount(1);
  // That card may come from the device's cache: the central assigns once the order in hand is
  // listened to (see `untilListening`).
  await untilListening(driverReads, 'driverUid');
  await touchScreen(page);

  const inOffice = (name: string) => central.page.getByRole('button', { name, exact: true });
  await boardRow(central.page, account.displayName).click();
  await inOffice('Asignar repartidor').click();
  await central.page
    .getByRole('radio', { name: new RegExp(shop.person('uno').displayName) })
    .click();
  await inOffice('Asignar pedido').click();
  await expect(page.getByText(ASSIGNED)).toBeVisible();
  await expect(carrying(page, 'Por salir')).toBeVisible();
  expect(await noticedBy(page)).toEqual(once(ASSIGNED));

  await page.reload();
  await expect(page.getByText('Calle Casa 123')).toBeVisible();
  // The same after the reload, before the central cancels.
  await untilListening(driverReads, 'driverUid');
  await touchScreen(page);
  expect(await noticedBy(page)).toEqual(nothing);

  await inOffice('Cancelar pedido').click();
  await central.page.getByRole('radio', { name: 'Sin stock' }).click();
  await inOffice('Cancelar pedido').click();
  await central.page
    .getByRole('group', { name: /¿Cancelar este pedido\?/ })
    .getByRole('button', { name: 'Cancelar pedido' })
    .click();
  await expect(page.getByText('Este pedido ya no es tuyo: la central lo cambió.')).toBeVisible();
  // The screen says it itself: sound and vibration, no toast.
  await expect.poll(() => noticedBy(page)).toEqual(once());
  expect([central, customer].flatMap((person) => person.errors).concat(errors)).toEqual([]);
});

test('the central hears a departure to approve, and the driver hears the answer', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  const central = await staffOf(actors, shop, 'central', '/central');
  await spyNotices(central.page);
  await central.page.goto('/central/jornadas');
  await expect(central.page.getByText('Nadie espera tu aprobación.')).toBeVisible();
  await touchScreen(central.page);

  await requestShiftOf(shop, 'uno');
  const asked = 'Hay una salida nueva por aprobar.';
  await expect(central.page.getByText(asked)).toBeVisible();
  expect(await noticedBy(central.page)).toEqual(once(asked));

  const driver = await staffOf(actors, shop, 'uno', '/reparto');
  await spyNotices(driver.page);
  const driverReads = await countFirestoreReads(driver.page);
  await driver.page.goto('/reparto');
  await expect(
    driver.page.getByRole('heading', { name: 'Tu jornada espera aprobación.' }),
  ).toBeVisible();
  // The central answers only once the driver's screen listens to the shift, or the emulator may
  // lose the answer (see `untilListening`; rg ×10, 2026-12-26).
  const shiftId = String(
    (await readDocument(`distributors/${shop.id}/driverShifts/${shop.person('uno').uid}`))?.shiftId,
  );
  await untilListening(driverReads, `/shifts/${shiftId}`);
  await touchScreen(driver.page);
  const card = central.page.locator('article').first();
  await card.getByRole('button', { name: 'Rechazar' }).click();
  await card.getByRole('button', { name: 'Rechazar jornada' }).click();
  await card.getByLabel('Por qué no sale').fill('Sin balones');
  await card.getByRole('button', { name: 'Rechazar jornada' }).click();
  const answer = 'La central no aprobó tu salida. Motivo: Sin balones';
  await expect(driver.page.getByText(answer)).toBeVisible();
  expect(await noticedBy(driver.page)).toEqual(once(answer));
  expect([central, driver].flatMap((person) => person.errors)).toEqual([]);
});
