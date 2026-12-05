import { expect, type Page } from '@playwright/test';
import { SEED_USERS } from '../../seed/data';
import { type Actors, PHONE, runOncePerActorDevices, test } from '../support/actors';
import { sendOrder, signInNewCustomer } from '../support/customer-order';
import { readDocument, uniqueTag, writeDocument } from '../support/emulator-admin';
import { NORTE } from '../support/order-fixtures';
import {
  createDriverWithoutShift,
  createTestDriver,
  signInStaff,
  staffActions,
} from '../support/staff-actions';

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

  // The office counts one cylinder less than declared and lets it out.
  expect(await dispatcher.approveShift(shiftId, { p00: 1 })).toMatchObject({ ok: true });
  await refresh(page);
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
  expect(route).toMatch(
    /^https:\/\/www\.google\.com\/maps\/dir\/\?api=1&destination=-12\.04\d+,-77\.04\d+&/,
  );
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
  const deliver = page.getByRole('button', { name: `Entregado · ${TOTAL}` });
  await expect(deliver).toBeDisabled();
  await page.getByRole('radio', { name: 'Efectivo' }).click();
  await page.getByLabel('¿Con cuánto pagó?').fill('30');
  await deliver.click();
  await expect(page.getByText('Revisa con cuánto pagó')).toBeVisible();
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
  await refresh(customer.page);
  await expect(h1(customer.page, 'Entregado.')).toBeVisible();
  // Once delivered, the driver no longer reads who it was.
  const driverActions = staffActions(page, { uid: account.uid, role: 'driver' });
  expect(await driverActions.contact(orderId)).toMatchObject({ ok: false, kind: 'denied' });
  expect([...customer.errors, ...driver.errors, ...office.errors]).toEqual([]);
});

async function cast(actors: Actors, testInfo: Parameters<typeof uniqueTag>[0]) {
  const tag = uniqueTag(testInfo);
  const first = await createTestDriver(`a${tag}`, { p00: 6 });
  const second = await createTestDriver(`b${tag}`, { p00: 6 });
  const one = await actors.open(PHONE);
  const two = await actors.open(PHONE);
  await signInStaff(one.page, first.account);
  await signInStaff(two.page, second.account);
  const customer = await actors.open(PHONE);
  await signInNewCustomer(customer.page, testInfo);
  return { one, two, customer, accounts: [first.account, second.account] };
}

test('two drivers press "Aceptar" on the same order: one wins, the other is told and the list refreshes', async ({
  actors,
}, testInfo) => {
  // PLAN 4.5, testing-strategy §3 flow 3, from the screen
  const { one, two, customer, accounts } = await cast(actors, testInfo);
  const orderId = await sendOrder(customer.page);
  await Promise.all([refresh(one.page), refresh(two.page)]);
  // The newest card is the customer's order: the lists have been read again.
  await expect(pendingCards(one.page).first()).toContainText(TOTAL);
  await expect(pendingCards(two.page).first()).toContainText(TOTAL);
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

  const stored = await readDocument(ORDER_PATH(orderId));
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
  const { one, customer, accounts } = await cast(actors, testInfo);
  const first = await sendOrder(customer.page);
  await refresh(one.page);
  await expect(pendingCards(one.page).first()).toContainText(TOTAL);
  await pendingCards(one.page)
    .first()
    .getByRole('button', { name: /^Aceptar/ })
    .click();
  await expect(carrying(one.page, 'Por salir')).toBeVisible();
  // Another tab of the same driver still shows the list; the answer to its tap is plain.
  const copy = await actors.open(PHONE);
  await signInStaff(copy.page, accounts[0]!);
  await expect(carrying(copy.page, 'Por salir')).toBeVisible();
  await expect(copy.page.getByRole('region', { name: 'Pedidos por tomar' })).toHaveCount(0);
  expect((await readDocument(ORDER_PATH(first)))?.driverUid).toBe(accounts[0]?.uid);
  expect([...one.errors, ...copy.errors]).toEqual([]);
});

test('a rejected shift tells why and lets the driver ask again', async ({ actors }, testInfo) => {
  // PLAN 5.1–5.2: the reason of the office reaches the driver
  const account = await createDriverWithoutShift(uniqueTag(testInfo));
  const now = new Date();
  const shiftId = `E2eRejected${account.uid}`.slice(0, 20);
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
