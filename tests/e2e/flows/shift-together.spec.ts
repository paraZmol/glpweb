import { expect, type Page } from '@playwright/test';
import { DESKTOP, PHONE, runOncePerActorDevices, test } from '../support/actors';
import { readDocument, uniqueTag } from '../support/emulator-admin';
import { countFirestoreReads, untilListening } from '../support/firestore-reads';
import {
  approveShiftOf,
  carrying,
  customerOf,
  h1,
  orderPath,
  ownShop,
  refresh,
  sendOrderTo,
  staffOf,
  pendingCards,
  untilNoPendingOrders,
} from '../support/own-shop-orders';
import { openAs, plant } from '../support/plant-walk';
import { signInAs, signInAsSeedUser } from '../support/sign-in';

test.skip(
  process.env.E2E_EMULATORS !== 'true' || process.env.E2E_ORDERS === 'closed',
  'Needs the seeded emulators with ordering open: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();
// Four or five people, each loading the app cold.
test.slow();

// PLAN 5.1-5.2 and 3.1-3.2, testing-strategy §3 flow 4 (first half): the driver asks to leave,
// two people of the office decide at the same moment, and the platform suspends the distributor
// while a driver is on the street. Each of them reads the others' step.

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const approve = (page: Page) => button(page, 'Aprobar salida');

test('the driver asks to leave, two people of the office approve at once: one wins, the other is told, the stock leaves the plant once', async ({
  actors,
}, testInfo) => {
  const shop = await plant(uniqueTag(testInfo));
  const driver = await actors.open(PHONE);
  const driverReads = await countFirestoreReads(driver.page);
  await signInAs(driver.page, shop.person('reparto'), '/reparto');
  const central = await openAs(actors, shop, 'central', DESKTOP);
  const owner = await openAs(actors, shop, 'titular', DESKTOP);
  for (const person of [central, owner]) await person.page.goto('/central/jornadas');
  for (const person of [central, owner]) {
    await expect(h1(person.page, 'Jornadas.')).toBeVisible();
    // The empty board is the server's answer: the request below has to arrive live.
    await expect(person.page.getByText('Nadie espera tu aprobación.')).toBeVisible();
  }

  // The request: every missing piece is told, then it goes and the office reads it by itself.
  await driver.page.getByRole('link', { name: 'Abrir jornada' }).first().click();
  await button(driver.page, 'Pedir salida').click();
  await expect(driver.page.getByText('Elige el vehículo con el que sales.')).toBeVisible();
  await driver.page.getByRole('radio', { name: /Moto roja/ }).click();
  await driver.page.getByLabel('Balón 10 kg · Marca Uno').fill('2');
  await driver.page.getByLabel('Kilometraje al salir').fill('5000');
  await button(driver.page, 'Pedir salida').click();
  await expect(
    driver.page.getByRole('heading', { name: 'Esperando que la central apruebe tu salida.' }),
  ).toBeVisible();
  const shiftId = String(
    (await readDocument(`distributors/${shop.id}/driverShifts/${shop.person('reparto').uid}`))
      ?.shiftId,
  );
  // The screen shows the request from its own copy before its listener is up: the office decides
  // only once the driver's screen listens, or the emulator may lose the answer (see
  // `untilListening`).
  await untilListening(driverReads, `/shifts/${shiftId}`);
  for (const person of [central, owner]) {
    await expect(person.page.getByText(shop.person('reparto').displayName).first()).toBeVisible();
    await expect(approve(person.page)).toBeEnabled();
  }

  // Both press at the same instant: a single approval, and the loser is told.
  await Promise.all([approve(central.page).click(), approve(owner.page).click()]);
  // The driver's notice lasts a few seconds: watch for it from now, not after the checks below
  // (on a slow runner they took longer than the notice stays; main, 2026-12-21).
  const driverTold = expect(driver.page.getByText('La central aprobó tu salida.'))
    .toBeVisible()
    .then(
      () => null,
      (error: unknown) => error,
    );
  const won = (page: Page) => page.getByText(/^Aprobaste la salida de /);
  const told = (page: Page) => page.getByText('Esta jornada ya la resolvió otra persona.');
  // The loser can read it twice for a moment: on the card and in the notice of the list.
  await expect(won(central.page).or(told(central.page)).first()).toBeVisible();
  await expect(won(owner.page).or(told(owner.page)).first()).toBeVisible();
  const winners = (await won(central.page).count()) + (await won(owner.page).count());
  expect(winners).toBe(1);
  testInfo.annotations.push({
    type: 'winner',
    description: (await won(central.page).count()) === 1 ? 'central' : 'owner',
  });
  expect(await readDocument(`distributors/${shop.id}/shifts/${shiftId}`)).toMatchObject({
    status: 'approved',
    approvedLoad: { p00: 2 },
  });
  expect(await readDocument(`distributors/${shop.id}/plantStock/p00`)).toMatchObject({ full: 38 });

  // The driver, who touched nothing, is told by itself: notice, and the card says it is out.
  const notSeen = await driverTold;
  if (notSeen) throw notSeen;
  await expect(driver.page.getByRole('link', { name: 'Ver pedidos' })).toBeVisible();
  await driver.page.getByRole('link', { name: 'Reparto' }).first().click();
  await expect(h1(driver.page, 'Tu reparto.')).toBeVisible();
  await expect(driver.page.getByText('No hay pedidos por tomar.')).toBeVisible();
  expect([driver, central, owner].flatMap((person) => person.errors)).toEqual([]);
});

test('suspended while a driver is on the street: nothing advances, nobody of the office writes, the order stays as it was and the customer still reads it', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  await approveShiftOf(shop, 'uno');
  const { actor: customer, account } = await customerOf(actors, shop, testInfo);
  const central = await staffOf(actors, shop, 'central', '/central');
  const driver = await staffOf(actors, shop, 'uno', '/reparto');
  await untilNoPendingOrders(driver.page);
  const orderId = await sendOrderTo(customer.page, shop);
  await expect(pendingCards(driver.page)).toHaveCount(1);
  await pendingCards(driver.page)
    .first()
    .getByRole('button', { name: /^Aceptar/ })
    .click();
  await button(driver.page, 'Voy en camino').click();
  await expect(carrying(driver.page, 'En camino')).toBeVisible();
  await central.page.goto('/central/pedidos');
  await expect(central.page.getByRole('heading', { level: 2, name: 'En camino 1' })).toBeVisible();
  await central.page
    .getByRole('button', { name: new RegExp(account.displayName) })
    .first()
    .click();
  await expect(button(central.page, 'Cancelar pedido')).toBeVisible();

  const admin = await actors.open(DESKTOP);
  await signInAsSeedUser(admin.page, 'admin');
  await admin.page.goto(`/plataforma/altas/${shop.id}`);
  await button(admin.page, 'Suspender').click();
  await button(admin.page, 'Sí, suspender').click();
  await expect(admin.page.getByText('Distribuidora suspendida.')).toBeVisible();

  // The office turns read-only without a reload; the driver reads why it cannot go on.
  await expect(central.page.getByText(/Hornilla suspendió tu distribuidora/).first()).toBeVisible();
  await expect(button(central.page, 'Cancelar pedido')).toHaveCount(0);
  await expect(driver.page.getByText('Distribuidora suspendida.')).toBeVisible();
  await expect(
    driver.page.getByText('La distribuidora está en solo lectura: el pedido no puede avanzar.'),
  ).toBeVisible();
  await expect(button(driver.page, 'Llegué')).toBeDisabled();
  // The address stays in the driver's hands: the delivery is theirs and the customer waits.
  await expect(driver.page.getByText('Calle Casa 123')).toBeVisible();

  // The customer keeps reading its order and cannot cancel it (somebody has it anyway).
  await refresh(customer.page);
  await expect(h1(customer.page, 'Tu pedido va en camino')).toBeVisible();
  await expect(button(customer.page, 'Cancelar pedido')).toHaveCount(0);
  expect(await readDocument(orderPath(shop, orderId))).toMatchObject({
    status: 'onTheWay',
    driverUid: shop.person('uno').uid,
  });
  expect([customer, central, driver, admin].flatMap((person) => person.errors)).toEqual([]);
});

test('suspended with an order still pending: the driver cannot take it, the customer can still cancel it (the one write left) and the list empties by itself', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  await approveShiftOf(shop, 'uno');
  const { actor: customer } = await customerOf(actors, shop, testInfo);
  const driver = await staffOf(actors, shop, 'uno', '/reparto');
  await untilNoPendingOrders(driver.page);
  const orderId = await sendOrderTo(customer.page, shop);
  await expect(pendingCards(driver.page)).toHaveCount(1);
  const admin = await actors.open(DESKTOP);
  await signInAsSeedUser(admin.page, 'admin');
  await admin.page.goto(`/plataforma/altas/${shop.id}`);
  await button(admin.page, 'Suspender').click();
  await button(admin.page, 'Sí, suspender').click();
  await expect(admin.page.getByText('Distribuidora suspendida.')).toBeVisible();
  await expect(driver.page.getByText('Distribuidora suspendida.')).toBeVisible();

  // The driver cannot accept what it still sees; the customer keeps the right to cancel.
  await expect(pendingCards(driver.page).first()).toContainText('S/ 50.00');
  await expect(
    pendingCards(driver.page)
      .first()
      .getByRole('button', { name: /^Aceptar/ }),
  ).toHaveCount(0);
  await button(customer.page, 'Cancelar pedido').click();
  await customer.page
    .getByRole('group', { name: '¿Cancelar este pedido? No tiene costo.' })
    .getByRole('button', { name: 'Cancelar pedido' })
    .click();
  await expect(h1(customer.page, 'Pedido cancelado')).toBeVisible();
  await expect(pendingCards(driver.page)).toHaveCount(0);
  expect(await readDocument(orderPath(shop, orderId))).toMatchObject({
    status: 'cancelled',
    cancellation: { reason: 'customerRequest' },
  });
  expect([customer, driver, admin].flatMap((person) => person.errors)).toEqual([]);
});
