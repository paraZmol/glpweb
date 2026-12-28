import { expect, type Page, type TestInfo } from '@playwright/test';
import { SEED_USERS } from '../../seed/data';
import { backdateArrivalAsAdmin } from '../../support/emulator';
import { type Actors, PHONE, runOncePerActorDevices, test } from '../support/actors';
import { sendOrder, signInNewCustomer } from '../support/customer-order';
import { readDocument, uniqueAutoId, uniqueTag, writeDocument } from '../support/emulator-admin';
import { driverWorld } from '../support/driver-world';
import { countFirestoreReads, untilListening } from '../support/firestore-reads';
import { NORTE } from '../support/order-fixtures';
import {
  approveShiftOf,
  customerOf,
  orderPath,
  ownShop,
  sendOrderTo,
  staffOf,
  TOTAL as SHOP_TOTAL,
  untilNoPendingOrders,
} from '../support/own-shop-orders';
import { signInAs } from '../support/sign-in';
import { createDriverWithoutShift, signInStaff, staffActions } from '../support/staff-actions';

test.skip(
  process.env.E2E_EMULATORS !== 'true' || process.env.E2E_ORDERS === 'closed',
  'Needs the seeded emulators with ordering open: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();
// Several people, each loading the app cold.
test.slow();

// PLAN 4.5 and 5.1–5.2 (minimum brought forward): the screens of the driver, with the other
// side of each step done through the repositories of the office, whose screens are another
// branch (`tests/e2e/support/staff-actions.ts`).

const ORDER_PATH = (id: string) => `distributors/${NORTE.id}/orders/${id}`;
const h1 = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });
const refresh = (page: Page) => page.getByRole('button', { name: 'Actualizar' }).click();
const carrying = (page: Page, step: string) => page.getByText(`Pedido · ${step}`, { exact: true });
const pendingCards = (page: Page) =>
  page.getByRole('region', { name: 'Pedidos por tomar' }).locator('article');
const TOTAL = 'S/ 48.00';

test('a driver opens a shift, the office approves it, the driver takes an order, delivers it and the customer sees it', async ({
  actors,
}, testInfo) => {
  // PLAN 4.5 + 5.1 + 5.2 + 5.4, testing-strategy §3 flow 1
  const customer = await actors.open(PHONE);
  const customerAccount = await signInNewCustomer(customer.page, testInfo);
  const account = await createDriverWithoutShift(uniqueTag(testInfo));
  const driver = await actors.open(PHONE);
  const driverReads = await countFirestoreReads(driver.page);
  await signInStaff(driver.page, account);
  const office = await actors.openSeed('dispatcherA');
  const dispatcher = staffActions(office.page, { uid: office.user.uid, role: 'dispatcher' });
  const page = driver.page;

  // Without a shift the orders screen says so and leads to opening one.
  await expect(h1(page, 'Sin jornada aprobada.')).toBeVisible();
  await page.getByRole('link', { name: 'Abrir jornada' }).first().click();
  await expect(h1(page, 'Tu jornada.')).toBeVisible();

  // The form tells every missing piece at once, each in its place.
  await page.getByRole('button', { name: 'Pedir salida' }).click();
  await expect(page.getByText('Elige el vehículo con el que sales.')).toBeVisible();
  await expect(page.getByText('Escribe el kilometraje en números enteros.')).toBeVisible();

  await page.getByRole('radio', { name: /Moto roja/ }).click();
  await page.getByLabel('Balón 10 kg · Marca Uno').fill('4');
  await page.getByLabel('Kilometraje al salir').fill('5000');
  await page.getByRole('button', { name: 'Pedir salida' }).click();
  await expect(page.getByText('Llevas más balones de los que caben en el vehículo.')).toBeVisible();
  await page.getByLabel('Balón 10 kg · Marca Uno').fill('2');
  await page.getByRole('button', { name: 'Pedir salida' }).click();
  await expect(
    page.getByRole('heading', { name: 'Esperando que la central apruebe tu salida.' }),
  ).toBeVisible();

  const shiftId = String(
    (await readDocument(`distributors/${NORTE.id}/driverShifts/${account.uid}`))?.shiftId,
  );
  expect(await readDocument(`distributors/${NORTE.id}/shifts/${shiftId}`)).toMatchObject({
    status: 'requested',
    declaredLoad: { p00: 2 },
    startOdometerKm: 5000,
    vehicle: { name: 'Moto roja' },
  });

  // Waiting: nothing to take yet, and the other screen says why.
  await page.getByRole('link', { name: 'Reparto' }).first().click();
  await expect(page.getByText('Tu jornada espera aprobación.')).toBeVisible();

  // The office counts one cylinder less than declared and lets it out, once the driver's screen
  // listens: it shows the request from its own copy before that (see `untilListening`).
  await untilListening(driverReads, `/shifts/${shiftId}`);
  expect(await dispatcher.approveShift(shiftId, { p00: 1 })).toMatchObject({ ok: true });
  await expect(h1(page, 'Tu reparto.')).toBeVisible();

  // A customer orders; the driver sees the order without a single personal datum.
  const orderId = await sendOrder(customer.page);
  await refresh(page);
  const card = pendingCards(page).first();
  await expect(card).toContainText('1 × Balón 10 kg · Marca Uno');
  await expect(card).toContainText(TOTAL);
  await expect(card).toContainText('La dirección exacta la ves cuando aceptes.');
  const before = await page.locator('main').innerText();
  for (const secret of [customerAccount.displayName, customerAccount.phone, 'Calle Casa 123']) {
    expect(before).not.toContain(secret);
  }

  // Accepting gives the contact and the way there.
  await card.getByRole('button', { name: /^Aceptar/ }).click();
  await expect(carrying(page, 'Por salir')).toBeVisible();
  await expect(page.getByText('Calle Casa 123')).toBeVisible();
  await expect(page.getByText('Portón verde')).toBeVisible();
  await expect(page.getByText(customerAccount.displayName, { exact: true })).toBeVisible();
  const route = await page.getByRole('link', { name: /Cómo llegar/ }).getAttribute('href');
  // Android hands the pin to the maps app the driver chose; elsewhere the Google Maps route.
  const android = /Android/.test(await page.evaluate(() => navigator.userAgent));
  expect(route).toMatch(
    android
      ? /^geo:-12\.04\d+,-77\.04\d+\?q=-12\.04\d+,-77\.04\d+$/
      : /^https:\/\/www\.google\.com\/maps\/dir\/\?api=1&destination=-12\.04\d+,-77\.04\d+&/,
  );
  await expect(page.getByText(/Úsalos solo para entregar este pedido/)).toBeVisible();
  await expect(page.getByRole('link', { name: /Llamar a/ })).toHaveAttribute('href', /^tel:\+51/);
  expect(await readDocument(ORDER_PATH(orderId))).toMatchObject({
    status: 'assigned',
    driverUid: account.uid,
    shiftId,
  });

  // One button per step; delivering asks how it was paid and keeps the total frozen.
  await page.getByRole('button', { name: 'Voy en camino' }).click();
  await expect(carrying(page, 'En camino')).toBeVisible();
  await page.getByRole('button', { name: 'Llegué' }).click();
  await expect(carrying(page, 'Llegaste')).toBeVisible();
  // PLAN 5.4: "Entregado" waits 30 s after arriving; the countdown has its own test.
  await backdateArrivalAsAdmin(NORTE.id, orderId);
  const deliver = page.getByRole('button', { name: `Entregado · ${TOTAL}` });
  await expect(deliver).toBeDisabled();
  // ux-reviewer (2026-12-28): what is missing leads to the payment, the keyboard on its first control.
  await page.getByRole('button', { name: 'Ir al cobro' }).click();
  const payment = page.getByRole('region', { name: 'Cobro' });
  await expect(payment.getByRole('radio').first()).toBeFocused();
  await expect(payment.getByText(`¿Cómo pagó ${TOTAL}?`)).toBeInViewport();
  await page.getByRole('radio', { name: 'Efectivo' }).click();
  // Nothing is filled in beforehand, and an amount that falls short does not enable the button.
  await expect(page.getByLabel('¿Con cuánto pagó?')).toHaveValue('');
  await expect(page.getByText('Escribe con cuánto pagó para entregar')).toBeVisible();
  await page.getByLabel('¿Con cuánto pagó?').fill('30');
  await expect(deliver).toBeDisabled();
  await expect(page.getByText(/^No alcanza: faltan S\/\s18\.00\.$/)).toBeVisible();
  await expect(page.getByText('Corrige con cuánto pagó para entregar')).toBeVisible();
  await page.getByRole('button', { name: 'S/ 50.00' }).click();
  await expect(page.getByText('Vuelto: S/ 2.00')).toBeVisible();
  await deliver.click();

  // Back to the orders; the customer reads the end.
  await expect(carrying(page, 'Llegaste')).toHaveCount(0);
  await expect(
    page
      .getByRole('region', { name: 'Pedidos por tomar' })
      .or(page.getByText('No hay pedidos por tomar.')),
  ).toBeVisible();
  expect(await readDocument(ORDER_PATH(orderId))).toMatchObject({
    status: 'delivered',
    payment: { method: 'cash', amountCents: 4800, paidWithCents: 5000, changeCents: 200 },
  });
  await expect(h1(customer.page, 'Entregado.')).toBeVisible();
  // Once delivered, the driver no longer reads who it was.
  const driverActions = staffActions(page, { uid: account.uid, role: 'driver' });
  expect(await driverActions.contact(orderId)).toMatchObject({ ok: false, kind: 'denied' });
  expect([...customer.errors, ...driver.errors, ...office.errors]).toEqual([]);
});

/**
 * Two drivers out on an own distributor and a customer of it: the seed is shared by every spec,
 * so its list of orders to take may hold orders of others when these run in parallel.
 */
async function cast(actors: Actors, testInfo: TestInfo) {
  const shop = await ownShop(testInfo);
  await Promise.all([approveShiftOf(shop, 'uno'), approveShiftOf(shop, 'dos')]);
  const one = await staffOf(actors, shop, 'uno', '/reparto');
  const two = await staffOf(actors, shop, 'dos', '/reparto');
  const { actor: customer } = await customerOf(actors, shop, testInfo);
  return {
    shop,
    one,
    two,
    customer,
    accounts: [shop.person('uno'), shop.person('dos')],
    send: () => sendOrderTo(customer.page, shop),
    path: (id: string) => orderPath(shop, id),
  };
}

test('two drivers press "Aceptar" on the same order: one wins, the other is told and the list refreshes', async ({
  actors,
}, testInfo) => {
  // PLAN 4.5, testing-strategy §3 flow 3, from the screen
  const { one, two, customer, accounts, send, path } = await cast(actors, testInfo);
  const orderId = await send();
  await Promise.all([refresh(one.page), refresh(two.page)]);
  // The newest card is the customer's order: the lists have been read again.
  await expect(pendingCards(one.page).first()).toContainText(SHOP_TOTAL);
  await expect(pendingCards(two.page).first()).toContainText(SHOP_TOTAL);
  const before = await pendingCards(two.page).count();

  await Promise.all(
    [one.page, two.page].map((page) =>
      pendingCards(page)
        .first()
        .getByRole('button', { name: /^Aceptar/ })
        .click(),
    ),
  );

  const told = (page: Page) => page.getByText('Otro repartidor tomó este pedido antes que tú.');
  const won = (page: Page) => carrying(page, 'Por salir');
  await expect(won(one.page).or(told(one.page))).toBeVisible();
  await expect(won(two.page).or(told(two.page))).toBeVisible();
  const winners = [await won(one.page).count(), await won(two.page).count()];
  expect(winners.reduce((a, b) => a + b, 0)).toBe(1);
  const [winner, loser] = winners[0] === 1 ? [one, two] : [two, one];
  testInfo.annotations.push({ type: 'winner', description: winners[0] === 1 ? 'first' : 'second' });
  await expect(told(loser.page)).toBeVisible();
  // The loser's list was read again: that order is no longer in it.
  await expect(pendingCards(loser.page)).toHaveCount(before - 1);

  const stored = await readDocument(path(orderId));
  expect(stored).toMatchObject({
    status: 'assigned',
    driverUid: accounts[winners[0] === 1 ? 0 : 1]?.uid,
  });
  await expect(winner.page.getByText('Calle Casa 123')).toBeVisible();
  expect([...one.errors, ...two.errors, ...customer.errors]).toEqual([]);
});

test('a driver with an order in hand finds it again on another device and is not offered the list', async ({
  actors,
}, testInfo) => {
  // PLAN 4.5, glp-domain: one order at a time per driver
  const { one, send, path, accounts } = await cast(actors, testInfo);
  const first = await send();
  await refresh(one.page);
  await expect(pendingCards(one.page).first()).toContainText(SHOP_TOTAL);
  await pendingCards(one.page)
    .first()
    .getByRole('button', { name: /^Aceptar/ })
    .click();
  await expect(carrying(one.page, 'Por salir')).toBeVisible();
  // Another tab of the same driver still shows the list; the answer to its tap is plain.
  const copy = await actors.open(PHONE);
  await signInAs(copy.page, accounts[0]!, '/reparto');
  await expect(carrying(copy.page, 'Por salir')).toBeVisible();
  await expect(copy.page.getByRole('region', { name: 'Pedidos por tomar' })).toHaveCount(0);
  expect((await readDocument(path(first)))?.driverUid).toBe(accounts[0]?.uid);
  expect([...one.errors, ...copy.errors]).toEqual([]);
});

test('a rejected shift tells why and lets the driver ask again', async ({ actors }, testInfo) => {
  // PLAN 5.1–5.2: the reason of the office reaches the driver
  const account = await createDriverWithoutShift(uniqueTag(testInfo));
  const now = new Date();
  const shiftId = uniqueAutoId('E2eNo');
  await writeDocument(`distributors/${NORTE.id}/shifts/${shiftId}`, {
    driverUid: account.uid,
    driverName: account.displayName,
    status: 'rejected',
    vehicle: {
      vehicleId: 'v00',
      kind: 'motorcycle',
      name: 'Moto roja',
      plate: 'DEM-001',
      capacityCylinders: 3,
    },
    helper: null,
    declaredLoad: { p00: 2 },
    approvedLoad: null,
    startOdometerKm: 100,
    decidedBy: SEED_USERS.dispatcherA.uid,
    decidedAt: now,
    rejectionNote: 'Falta stock en planta',
    currentOrderId: null,
    createdAt: now,
    updatedAt: now,
  });
  await writeDocument(`distributors/${NORTE.id}/driverShifts/${account.uid}`, {
    shiftId,
    updatedAt: now,
  });
  const driver = await actors.open(PHONE);
  await signInStaff(driver.page, account);
  await expect(h1(driver.page, 'Sin jornada aprobada.')).toBeVisible();
  await expect(driver.page.getByText('Motivo: Falta stock en planta')).toBeVisible();
  await driver.page.getByRole('link', { name: 'Abrir jornada' }).first().click();
  await expect(driver.page.getByText('Falta stock en planta')).toBeVisible();
  await expect(driver.page.getByRole('heading', { name: 'Pide otra salida.' })).toBeVisible();
  await expect(driver.page.getByRole('button', { name: 'Pedir salida' })).toBeVisible();
  expect(driver.errors).toEqual([]);
});

test('cash is never filled in beforehand: "Entregado" waits for "Justo", a bill or an amount', async ({
  actors,
}, testInfo) => {
  // Review of the driver screens, item 6
  const { driver, actions, orderId } = await driverWorld(actors, testInfo);
  const page = driver.page;
  expect(await actions.accept(orderId)).toMatchObject({ ok: true });
  expect(await actions.start(orderId)).toMatchObject({ ok: true });
  expect(await actions.arrive(orderId)).toMatchObject({ ok: true });
  await expect(carrying(page, 'Llegaste')).toBeVisible();
  await backdateArrivalAsAdmin(NORTE.id, orderId);
  const deliver = page.getByRole('button', { name: `Entregado · ${TOTAL}` });
  await expect(deliver).toBeDisabled();
  await page.getByRole('radio', { name: 'Efectivo' }).click();
  await expect(page.getByLabel('¿Con cuánto pagó?')).toHaveValue('');
  await expect(deliver).toBeDisabled();
  await page.getByRole('button', { name: 'Justo' }).click();
  await expect(page.getByLabel('¿Con cuánto pagó?')).toHaveValue('48.00');
  await expect(deliver).toBeEnabled();
  await page.getByLabel('¿Con cuánto pagó?').fill('');
  await expect(deliver).toBeDisabled();
  await page.getByLabel('¿Con cuánto pagó?').fill('60');
  await expect(deliver).toBeEnabled();
  await expect(page.getByText('Vuelto: S/ 12.00')).toBeVisible();
  expect(driver.errors).toEqual([]);
});

test('without a connection the payment and the total stay, and the button says why it waits', async ({
  actors,
}, testInfo) => {
  // Review of the driver screens, item 1: nothing is queued
  const { driver, actions, orderId } = await driverWorld(actors, testInfo);
  const page = driver.page;
  expect(await actions.accept(orderId)).toMatchObject({ ok: true });
  expect(await actions.start(orderId)).toMatchObject({ ok: true });
  expect(await actions.arrive(orderId)).toMatchObject({ ok: true });
  await expect(carrying(page, 'Llegaste')).toBeVisible();
  await backdateArrivalAsAdmin(NORTE.id, orderId);
  await page.getByRole('radio', { name: 'Efectivo' }).click();
  await page.getByRole('button', { name: 'Justo' }).click();
  const deliver = page.getByRole('button', { name: `Entregado · ${TOTAL}` });
  // The backdated arrival has reached the screen before the signal goes.
  await expect(deliver).toBeEnabled();
  await page.context().setOffline(true);
  await expect(page.getByText('Sin conexión: no se puede marcar todavía')).toBeVisible();
  await expect(page.getByText('¿Cómo pagó S/ 48.00?')).toBeVisible();
  await expect(deliver).toBeDisabled();
  await expect(deliver).toHaveAccessibleDescription(/Sin conexión/);
  await expect(page.getByText('Vuelto: S/ 0.00')).toBeVisible();
  await page.context().setOffline(false);
  await expect(deliver).toBeEnabled();
});

test('the central cancels the order in hand: the driver is told by itself and goes back to the list', async ({
  actors,
}, testInfo) => {
  // Review of the driver screens, item 2: live, no reload, no "Actualizar"
  const { driver, actions, orderId } = await driverWorld(actors, testInfo);
  const page = driver.page;
  expect(await actions.accept(orderId)).toMatchObject({ ok: true });
  await expect(carrying(page, 'Por salir')).toBeVisible();
  await expect(page.getByText(/^Actualizado /)).toBeVisible();
  const office = await actors.openSeed('dispatcherA');
  const dispatcher = staffActions(office.page, { uid: office.user.uid, role: 'dispatcher' });
  expect(await dispatcher.cancel(orderId, 'assigned', 'other', 'Prueba')).toMatchObject({
    ok: true,
  });
  await expect(page.getByText('Este pedido ya no es tuyo: la central lo cambió.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Llamar a la central' })).toHaveAttribute(
    'href',
    /^tel:\+51/,
  );
  await page.getByRole('button', { name: 'Volver a los pendientes' }).click();
  await expect(carrying(page, 'Por salir')).toHaveCount(0);
  await expect(
    page
      .getByRole('region', { name: 'Pedidos por tomar' })
      .or(page.getByText('No hay pedidos por tomar.')),
  ).toBeVisible();
  expect([...driver.errors, ...office.errors]).toEqual([]);
});

test('a new order shows up in the pending list without reloading', async ({ actors }, testInfo) => {
  // Review of the driver screens, item 2: the list follows the tab while it is visible. On an
  // own distributor: the seed's list may grow with other specs' orders meanwhile.
  const { one, send } = await cast(actors, testInfo);
  const page = one.page;
  await expect(page.getByRole('heading', { level: 1, name: 'Tu reparto.' })).toBeVisible();
  await untilNoPendingOrders(page);
  await send();
  await expect(pendingCards(page)).toHaveCount(1);
  await expect(pendingCards(page).first()).toContainText(SHOP_TOTAL);
  await expect(
    page.getByText('Al aceptar, el pedido es tuyo hasta entregarlo.').first(),
  ).toBeVisible();
  expect(one.errors).toEqual([]);
});
