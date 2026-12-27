import { expect, type Page } from '@playwright/test';
import { backdateArrivalAsAdmin, backdateShiftAsAdmin } from '../../support/emulator';
import { DESKTOP, PHONE, runOncePerActorDevices, test } from '../support/actors';
import { countDocuments, readDocument } from '../support/emulator-admin';
import { countFirestoreReads, untilListening } from '../support/firestore-reads';
import type { OwnDistributor } from '../support/own-distributor';
import {
  customerOf,
  h1,
  orderPath,
  sendOrderTo,
  untilNoPendingOrders,
} from '../support/own-shop-orders';
import { openAs } from '../support/plant-walk';
import { button, dayShop, PAUSED, writeShift } from '../support/shift-day';
import { signInAs } from '../support/sign-in';
import { staffActions } from '../support/staff-actions';
import { freezeScreen, lookAway } from '../support/tab-visibility';

test.skip(
  process.env.E2E_EMULATORS !== 'true' || process.env.E2E_ORDERS === 'closed',
  'Needs the seeded emulators with ordering open: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();
test.slow();

// PLAN 5.3-5.5: what the rules and the transactions decide when two people act on the same
// shift at the same instant. Whoever loses is told or waits; the database ends in one state and
// every screen shows that state.

const shiftPath = (shop: OwnDistributor, id: string) => `distributors/${shop.id}/shifts/${id}`;
const stockPath = (shop: OwnDistributor) => `distributors/${shop.id}/plantStock/p00`;
const CARRYING = 'Termina o devuelve tu pedido antes de cerrar la jornada.';

test('the owner cannot settle a shift whose driver still holds an order: the form is not offered, the repository refuses, nothing moves', async ({
  actors,
}, testInfo) => {
  const shop = await dayShop(testInfo);
  const shiftId = await writeShift(shop, 'reparto', 'approved');
  const { actor: customer } = await customerOf(actors, shop, testInfo);
  const driver = await openAs(actors, shop, 'reparto', PHONE);
  const owner = await openAs(actors, shop, 'titular', DESKTOP);
  await untilNoPendingOrders(driver.page);
  const customerReads = await countFirestoreReads(customer.page);
  const orderId = await sendOrderTo(customer.page, shop);
  // The driver accepts at once and nothing else writes the order: the customer must listen.
  await untilListening(customerReads, `/orders/${orderId}`);
  await button(driver.page, /^Aceptar/).click();
  await expect(driver.page.getByText('Pedido · Por salir', { exact: true })).toBeVisible();

  // The driver cannot end it either: the button waits for the order.
  await driver.page.getByRole('link', { name: 'Terminar jornada' }).click();
  await expect(driver.page.getByText(CARRYING)).toBeVisible();
  await expect(button(driver.page, 'Terminar jornada')).toBeDisabled();

  // The owner has nothing to settle: no form, and the repository refuses.
  await owner.page.goto(`/central/jornadas/${shiftId}`);
  await expect(owner.page.getByText(/se liquida cuando quien reparte la termina/)).toBeVisible();
  await expect(button(owner.page, 'Liquidar jornada')).toHaveCount(0);
  const settled = await staffActions(
    owner.page,
    { uid: shop.founder.uid, role: 'owner' },
    shop.id,
  ).settleShift(shiftId, {
    returnedFull: { p00: 3 },
    emptiesReceived: { p00: 0 },
    cashReceivedCents: 0,
    note: '',
  });
  expect(settled.ok).toBe(false);
  expect(await readDocument(shiftPath(shop, shiftId))).toMatchObject({
    status: 'approved',
    currentOrderId: orderId,
  });
  expect(await readDocument(stockPath(shop))).toMatchObject({ full: 40, empty: 10 });
  expect(await readDocument(`distributors/${shop.id}/shiftSettlements/${shiftId}`)).toBeNull();
  await expect(h1(customer.page, 'Un repartidor tiene tu pedido')).toBeVisible();
  expect([customer, driver, owner].flatMap((person) => person.errors)).toEqual([]);
});

test('the same shift settled from two tabs of the owner at the same instant: one wins, the other is told, the cylinders go back once', async ({
  actors,
}, testInfo) => {
  const shop = await dayShop(testInfo);
  const shiftId = await writeShift(shop, 'reparto', 'closing');
  const tabs = [
    await openAs(actors, shop, 'titular', DESKTOP),
    await openAs(actors, shop, 'titular', DESKTOP),
  ];
  for (const tab of tabs) {
    await tab.page.goto(`/central/jornadas/${shiftId}`);
    await tab.page.getByLabel('Llenos devueltos').fill('3');
    await tab.page.getByLabel('Vacíos recibidos').fill('0');
    await tab.page.getByLabel('Efectivo recibido').fill('0');
    await button(tab.page, 'Liquidar jornada').click();
    await expect(button(tab.page, /^Liquidar$/)).toBeEnabled();
  }

  await Promise.all(tabs.map((tab) => button(tab.page, /^Liquidar$/).click()));

  const won = (page: Page) => page.getByText(/^Liquidada el/);
  const told = (page: Page) => page.getByText(/Esta jornada no está por liquidar/);
  for (const tab of tabs) await expect(won(tab.page).or(told(tab.page))).toBeVisible();
  const winners = (await won(tabs[0]!.page).count()) + (await won(tabs[1]!.page).count());
  testInfo.annotations.push({
    type: 'screens',
    description: `winners shown: ${winners}; told: ${
      (await told(tabs[0]!.page).count()) + (await told(tabs[1]!.page).count())
    }`,
  });
  expect(winners).toBeLessThanOrEqual(1);

  // The database holds one settlement and one return, whatever each tab shows right now.
  expect(await readDocument(shiftPath(shop, shiftId))).toMatchObject({ status: 'closed' });
  expect(await readDocument(stockPath(shop))).toMatchObject({ full: 43, empty: 10 });
  expect(await countDocuments(`distributors/${shop.id}/shiftSettlements`)).toBe(1);
  // The first stock and one shiftReturn: a second return would have left a third.
  expect(await countDocuments(`distributors/${shop.id}/stockMovements`)).toBe(2);
  // Whoever lost reads the truth after looking again.
  for (const tab of tabs) {
    await tab.page.reload();
    await expect(won(tab.page)).toBeVisible();
  }
  expect(tabs.flatMap((tab) => tab.errors)).toEqual([]);
});

test('the driver and the office pause the same shift at once: it is paused once and everybody reads the pause', async ({
  actors,
}, testInfo) => {
  // Found by flow-tester (2026-12-16): the office panel used to re-read the status at click time
  // and RESUME a driver who paused first. The panel now closes and says the driver is paused.
  const shop = await dayShop(testInfo);
  const shiftId = await writeShift(shop, 'reparto', 'approved');
  await backdateShiftAsAdmin(shop.id, shiftId);
  const name = shop.person('reparto').displayName;
  const driver = await actors.open(PHONE);
  const driverReads = await countFirestoreReads(driver.page);
  await signInAs(driver.page, shop.person('reparto'), '/reparto');
  const central = await openAs(actors, shop, 'central', DESKTOP);
  await central.page.goto('/central/jornadas');
  await button(central.page, `Pausar a ${name}`).click();
  await expect(button(central.page, 'Pausar jornada')).toBeEnabled();
  await expect(button(driver.page, 'Pausar jornada')).toBeEnabled();
  // That button shows from the first read: whoever wins, the driver's screen must be listening.
  await untilListening(driverReads, `/shifts/${shiftId}`);

  // If the driver lands first, the office panel closes before its click: that click has nothing
  // left to press, and the board says the driver is already paused.
  await Promise.all([
    button(central.page, 'Pausar jornada')
      .click({ timeout: 5_000 })
      .catch(() => undefined),
    button(driver.page, 'Pausar jornada').click(),
  ]);

  await expect(driver.page.getByText(PAUSED)).toBeVisible();
  await expect(button(central.page, `Reanudar a ${name}`)).toBeVisible();
  await expect(button(central.page, 'Pausar jornada')).toHaveCount(0);
  expect(await readDocument(shiftPath(shop, shiftId))).toMatchObject({ status: 'paused' });
  expect([driver, central].flatMap((person) => person.errors)).toEqual([]);
});

test('the office pauses from a screen that did not see the driver pause and resume: the driver wins, the shift ends running', async ({
  actors,
}, testInfo) => {
  const shop = await dayShop(testInfo);
  const shiftId = await writeShift(shop, 'reparto', 'approved');
  await backdateShiftAsAdmin(shop.id, shiftId);
  const name = shop.person('reparto').displayName;
  const driver = await openAs(actors, shop, 'reparto', PHONE);
  const central = await openAs(actors, shop, 'central', DESKTOP);
  await central.page.goto('/central/jornadas');
  await expect(button(central.page, `Pausar a ${name}`)).toBeVisible();
  // The dispatcher's tab goes to the background: it keeps showing a running shift.
  await freezeScreen(central.page);
  await expect(button(central.page, `Pausar a ${name}`)).toBeVisible();
  await lookAway(central.page, 'hidden');

  await button(driver.page, 'Pausar jornada').click();
  await expect(driver.page.getByText(PAUSED)).toBeVisible();
  await backdateShiftAsAdmin(shop.id, shiftId);
  await expect(button(driver.page, 'Reanudar')).toBeEnabled();
  await button(central.page, `Pausar a ${name}`).click();
  await expect(button(central.page, 'Pausar jornada')).toBeEnabled();

  // The pace is 10 s from the last change: the resume lands either before the office pause
  // (then the pause is too soon) or after it was refused (nothing to pause).
  await Promise.all([
    button(central.page, 'Pausar jornada').click(),
    button(driver.page, 'Reanudar').click(),
  ]);

  await expect(driver.page.getByText(PAUSED)).toHaveCount(0);
  await expect(button(driver.page, 'Pausar jornada')).toBeVisible();
  await lookAway(central.page, 'visible');
  await expect(button(central.page, `Reanudar a ${name}`)).toHaveCount(0);
  expect(await readDocument(shiftPath(shop, shiftId))).toMatchObject({ status: 'approved' });
  expect([driver, central].flatMap((person) => person.errors)).toEqual([]);
});

test('"Entregado" is refused before 30 s after arriving and accepted at 31 s by the rules; the screen waits by itself and never sends a refused write', async ({
  actors,
}, testInfo) => {
  const shop = await dayShop(testInfo);
  const shiftId = await writeShift(shop, 'reparto', 'approved');
  const uid = shop.person('reparto').uid;
  const { actor: customer } = await customerOf(actors, shop, testInfo);
  const driver = await openAs(actors, shop, 'reparto', PHONE);
  const act = staffActions(driver.page, { uid, role: 'driver' }, shop.id);

  // By the repository: an arrival 25 s ago is refused, 31 s ago goes through. Not 29 s: the
  // rules read the clock when the write lands, and a busy machine takes more than a second.
  const customerReads = await countFirestoreReads(customer.page);
  const first = await sendOrderTo(customer.page, shop);
  // The steps below are written in a moment: the customer's screen must already listen.
  await untilListening(customerReads, `/orders/${first}`);
  expect((await act.accept(first)).ok).toBe(true);
  expect((await act.start(first)).ok).toBe(true);
  expect((await act.arrive(first)).ok).toBe(true);
  await backdateArrivalAsAdmin(shop.id, first, 25);
  const early = await act.deliverAsIs(first, 4800);
  expect(early.ok).toBe(false);
  expect(await readDocument(orderPath(shop, first))).toMatchObject({ status: 'arrived' });
  expect(await readDocument(shiftPath(shop, shiftId))).toMatchObject({ currentOrderId: first });
  await expect(h1(customer.page, 'Tu repartidor llegó')).toBeVisible();
  await backdateArrivalAsAdmin(shop.id, first, 31);
  expect((await act.deliverAsIs(first, 4800)).ok).toBe(true);
  await expect(h1(customer.page, 'Entregado')).toBeVisible();
  expect(await readDocument(shiftPath(shop, shiftId))).toMatchObject({ soldLoad: { p00: 1 } });

  // By the screen: 29 s ago it counts the second that is left, and delivers when it is over.
  // The pending list of the driver listens again since the delivery.
  await untilNoPendingOrders(driver.page);
  const second = await sendOrderTo(customer.page, shop);
  await button(driver.page, /^Aceptar/).click();
  await button(driver.page, 'Voy en camino').click();
  await button(driver.page, 'Llegué').click();
  await expect(driver.page.getByText('Pedido · Llegaste', { exact: true })).toBeVisible();
  await backdateArrivalAsAdmin(shop.id, second, 29);
  await driver.page.getByRole('radio', { name: 'Efectivo' }).click();
  await driver.page.getByRole('button', { name: 'Justo' }).click();
  const deliver = button(driver.page, 'Entregado · S/ 48.00');
  await expect(deliver).toBeEnabled({ timeout: 10_000 });
  await deliver.click();
  await expect(driver.page.getByText('Entregado. Cobraste S/ 48.00.')).toBeVisible();
  await expect(h1(customer.page, 'Entregado')).toBeVisible();
  expect(await readDocument(shiftPath(shop, shiftId))).toMatchObject({ soldLoad: { p00: 2 } });
  expect([customer, driver].flatMap((person) => person.errors)).toEqual([]);
});

test('the driver ends the shift while the office gives it an order at the same instant: one of the two wins and the shift never closes with an order in hand', async ({
  actors,
}, testInfo) => {
  const shop = await dayShop(testInfo);
  const shiftId = await writeShift(shop, 'reparto', 'approved');
  const uid = shop.person('reparto').uid;
  const { actor: customer } = await customerOf(actors, shop, testInfo);
  const driver = await actors.open(PHONE);
  const driverReads = await countFirestoreReads(driver.page);
  await signInAs(driver.page, shop.person('reparto'), '/reparto');
  const central = await openAs(actors, shop, 'central', DESKTOP);
  const customerReads = await countFirestoreReads(customer.page);
  const orderId = await sendOrderTo(customer.page, shop);
  await untilListening(customerReads, `/orders/${orderId}`);
  await driver.page.getByRole('link', { name: 'Terminar jornada' }).click();
  await driver.page.getByLabel('Kilometraje de llegada').fill('1030');
  await button(driver.page, 'Terminar jornada').click();
  await expect(button(driver.page, 'Sí, terminar')).toBeEnabled();
  await central.page.goto('/central/pedidos');
  const give = staffActions(
    central.page,
    { uid: shop.person('central').uid, role: 'dispatcher' },
    shop.id,
  );

  // The end screen listens to the order in hand: if the office wins, it has to learn it live.
  await untilListening(driverReads, 'driverUid');
  const [, given] = await Promise.all([
    button(driver.page, 'Sí, terminar').click(),
    give.assign(orderId, uid),
  ]);

  const shift = await readDocument(shiftPath(shop, shiftId));
  const order = await readDocument(orderPath(shop, orderId));
  if (given.ok) {
    testInfo.annotations.push({ type: 'winner', description: 'office' });
    expect(order).toMatchObject({ status: 'assigned', driverUid: uid });
    expect(shift).toMatchObject({ status: 'approved', currentOrderId: orderId });
    await expect(driver.page.getByText(CARRYING).first()).toBeVisible();
    await expect(h1(customer.page, 'Un repartidor tiene tu pedido')).toBeVisible();
  } else {
    testInfo.annotations.push({ type: 'winner', description: 'driver' });
    expect(order).toMatchObject({ status: 'pending', driverUid: null });
    expect(shift).toMatchObject({ status: 'closing' });
    await expect(driver.page.getByText('Por liquidar', { exact: true })).toBeVisible();
    // Its order never moved: the screen it was sent from still says it waits for a driver
    // (headed "Pedido enviado." as long as the customer stays on it).
    await expect(
      customer.page.getByRole('status').filter({ hasText: /^Esperando repartidor\./ }),
    ).toBeVisible();
    await expect(h1(customer.page, 'Pedido enviado.')).toBeVisible();
  }
  expect([customer, driver, central].flatMap((person) => person.errors)).toEqual([]);
});
