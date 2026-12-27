import { expect } from '@playwright/test';
import { backdateArrivalAsAdmin, backdateShiftAsAdmin } from '../../support/emulator';
import { DESKTOP, PHONE, runOncePerActorDevices, test } from '../support/actors';
import { countDocuments, readDocument } from '../support/emulator-admin';
import { countFirestoreReads, untilListening } from '../support/firestore-reads';
import {
  boardRow,
  customerOf,
  h1,
  orderPath,
  pendingCards,
  sendOrderTo,
  untilNoPendingOrders,
} from '../support/own-shop-orders';
import { DENIED, directRead, openAs, tokenOf } from '../support/plant-walk';
import {
  askToLeave,
  button,
  collectAndDeliver,
  dayShop,
  PAUSED,
  shiftIdOf,
  TOTAL,
} from '../support/shift-day';
import { signInAs } from '../support/sign-in';
import { staffActions } from '../support/staff-actions';

test.skip(
  process.env.E2E_EMULATORS !== 'true' || process.env.E2E_ORDERS === 'closed',
  'Needs the seeded emulators with ordering open: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();
test.setTimeout(360_000);

// PLAN 5.1-5.5, testing-strategy §3 flow 4 (whole): one working day with the owner, the
// dispatcher, the driver and two customers on screen at once, nobody reloading. Each of them is
// asked what they see after every step of the others.

const YAPE_LINE = 'Paga con Yape o Plin: 900 000 096';

test('a full day: load approved, two orders (cash with change, Yape), an office pause while carrying, the end, a settlement with a difference and the plant stock squared', async ({
  actors,
}, testInfo) => {
  const shop = await dayShop(testInfo);
  const name = shop.person('reparto').displayName;
  const owner = await openAs(actors, shop, 'titular', DESKTOP);
  const central = await openAs(actors, shop, 'central', DESKTOP);
  const driver = await actors.open(PHONE);
  const driverReads = await countFirestoreReads(driver.page);
  await signInAs(driver.page, shop.person('reparto'), '/reparto');
  const { actor: ann, account: annAccount } = await customerOf(actors, shop, testInfo);
  const { actor: ben } = await customerOf(actors, shop, testInfo);
  const annReads = await countFirestoreReads(ann.page);
  const benReads = await countFirestoreReads(ben.page);
  const all = [owner, central, driver, ann, ben];

  // 1. The driver asks to leave with 3 cylinders; the owner (and the dispatcher) read it live.
  for (const person of [owner, central]) await person.page.goto('/central/jornadas');
  for (const person of [owner, central]) {
    await expect(h1(person.page, 'Jornadas.')).toBeVisible();
    // The empty board is the server's answer: the request below has to arrive live.
    await expect(person.page.getByText('Nadie espera tu aprobación.')).toBeVisible();
  }
  await askToLeave(driver.page, '3', '5000');
  const shiftId = await shiftIdOf(shop, 'reparto');
  // The screen shows the request from its own copy before its listener is up: the owner approves
  // only once the driver's screen listens (see `untilListening`).
  await untilListening(driverReads, `/shifts/${shiftId}`);
  for (const person of [owner, central]) {
    await expect(person.page.getByText(name).first()).toBeVisible();
    await expect(button(person.page, 'Aprobar salida')).toBeEnabled();
  }
  await button(owner.page, 'Aprobar salida').click();
  // The driver's notice lasts a few seconds: watch for it from the click (shift-together.spec).
  const driverTold = expect(driver.page.getByText('La central aprobó tu salida.'))
    .toBeVisible()
    .then(
      () => null,
      (error: unknown) => error,
    );
  await expect(owner.page.getByText(`Aprobaste la salida de ${name}.`)).toBeVisible();
  // The dispatcher's board moves by itself, and the driver is told.
  await expect(central.page.getByText('Nadie espera tu aprobación.')).toBeVisible();
  const notSeen = await driverTold;
  if (notSeen) throw notSeen;
  expect(await readDocument(`distributors/${shop.id}/shifts/${shiftId}`)).toMatchObject({
    status: 'approved',
    approvedLoad: { p00: 3 },
  });
  expect(await readDocument(`distributors/${shop.id}/plantStock/p00`)).toMatchObject({
    full: 37,
    empty: 10,
  });
  await driver.page.getByRole('link', { name: 'Reparto' }).first().click();
  await expect(h1(driver.page, 'Tu reparto.')).toBeVisible();
  await untilNoPendingOrders(driver.page);

  // 2. Ann orders; she reads where to pay with Yape; the driver takes it, cash with change.
  const first = await sendOrderTo(ann.page, shop);
  await untilListening(annReads, `/orders/${first}`);
  await expect(ann.page.getByText(YAPE_LINE)).toBeVisible();
  await expect(pendingCards(driver.page)).toHaveCount(1);
  await button(driver.page, /^Aceptar/).click();
  await expect(
    ann.page.getByRole('heading', { level: 1, name: 'Un repartidor tiene tu pedido' }),
  ).toBeVisible();
  await expect(ann.page.getByText(YAPE_LINE)).toBeVisible();
  await expect(pendingCards(driver.page)).toHaveCount(0);
  await button(driver.page, 'Voy en camino').click();
  await expect(h1(ann.page, 'Tu pedido va en camino')).toBeVisible();
  await button(driver.page, 'Llegué').click();
  await expect(h1(ann.page, 'Tu repartidor llegó')).toBeVisible();
  await backdateArrivalAsAdmin(shop.id, first);
  await collectAndDeliver(driver.page, { method: 'Efectivo', paidWith: '50', change: 'S/ 2.00' });
  await expect(h1(ann.page, 'Entregado')).toBeVisible();
  const annPaid = ann.page.getByRole('region', { name: 'Pago' });
  await expect(annPaid).toContainText(/Total\s*S\/ 48\.00/);
  await expect(annPaid).toContainText(/Pagaste con\s*S\/ 50\.00/);
  await expect(annPaid).toContainText(/Vuelto\s*S\/ 2\.00/);
  await expect(ann.page.getByText(YAPE_LINE)).toHaveCount(0);

  // 3. Ben orders; the driver takes it and is on the way. The office sees who carries what.
  // The pending list of the driver listens again since the delivery.
  await untilNoPendingOrders(driver.page);
  const second = await sendOrderTo(ben.page, shop);
  await untilListening(benReads, `/orders/${second}`);
  await expect(ben.page.getByText(YAPE_LINE)).toBeVisible();
  await expect(pendingCards(driver.page)).toHaveCount(1);
  await button(driver.page, /^Aceptar/).click();
  await button(driver.page, 'Voy en camino').click();
  await expect(h1(ben.page, 'Tu pedido va en camino')).toBeVisible();
  await expect(central.page.getByText(/· En camino/)).toBeVisible();

  // 4. The dispatcher pauses the driver while it carries Ben's order.
  await backdateShiftAsAdmin(shop.id, shiftId);
  await button(central.page, `Pausar a ${name}`).click();
  await button(central.page, 'Pausar jornada').click();
  await expect(button(central.page, `Reanudar a ${name}`)).toBeVisible();
  await expect(button(owner.page, `Reanudar a ${name}`)).toBeVisible();
  await expect(driver.page.getByText(PAUSED)).toBeVisible();
  // The driver keeps the order in hand; Ben still sees it on the way.
  await expect(driver.page.getByText('Pedido · En camino', { exact: true })).toBeVisible();
  await expect(h1(ben.page, 'Tu pedido va en camino')).toBeVisible();

  // 5. Paused, it still finishes Ben's order: Yape this time. Ben reads it paid with Yape.
  await button(driver.page, 'Llegué').click();
  await expect(h1(ben.page, 'Tu repartidor llegó')).toBeVisible();
  await backdateArrivalAsAdmin(shop.id, second);
  await collectAndDeliver(driver.page, { method: 'Yape' });
  await expect(h1(ben.page, 'Entregado')).toBeVisible();
  await expect(ben.page.getByRole('region', { name: 'Pago' })).toContainText(/Pagaste con\s*Yape/);
  await expect(ben.page.getByText(YAPE_LINE)).toHaveCount(0);

  // 6. Ann orders again while the driver is paused and free: the driver is offered nothing and
  // the central cannot give it the order, on screen or by the repository.
  const third = await sendOrderTo(ann.page, shop);
  await expect(driver.page.getByText(PAUSED)).toBeVisible();
  await expect(pendingCards(driver.page)).toHaveCount(0);
  await central.page.goto('/central/pedidos');
  await boardRow(central.page, annAccount.displayName).click();
  await button(central.page, 'Asignar repartidor').click();
  await expect(
    central.page.getByText(/Ahora no hay repartidores con la jornada aprobada/),
  ).toBeVisible();
  const asked = await staffActions(
    central.page,
    { uid: shop.person('central').uid, role: 'dispatcher' },
    shop.id,
  ).assign(third, shop.person('reparto').uid);
  expect(asked.ok).toBe(false);
  expect(await readDocument(orderPath(shop, third))).toMatchObject({
    status: 'pending',
    driverUid: null,
  });
  await expect(pendingCards(driver.page)).toHaveCount(0);

  // The dispatcher resumes (the rules ask 10 s since the pause): the driver is offered the
  // order by itself; Ann cancels it and the list empties.
  // Backdated like the pause: the browser and the rules read the clock of the same laptop, and
  // when Windows set it back 4 s during a run (2026-12-20) the rules refused the resume.
  await backdateShiftAsAdmin(shop.id, shiftId);
  await central.page.goto('/central/jornadas');
  await button(central.page, `Reanudar a ${name}`).click();
  await expect(button(central.page, `Pausar a ${name}`)).toBeVisible();
  await expect(driver.page.getByText(PAUSED)).toHaveCount(0);
  await expect(pendingCards(driver.page)).toHaveCount(1);
  await button(ann.page, 'Cancelar pedido').click();
  await ann.page
    .getByRole('group', { name: '¿Cancelar este pedido? No tiene costo.' })
    .getByRole('button', { name: 'Cancelar pedido' })
    .click();
  await expect(h1(ann.page, 'Pedido cancelado')).toBeVisible();
  await expect(pendingCards(driver.page)).toHaveCount(0);

  // 7. The driver ends the shift: "Por liquidar" for the office, without a sol of money.
  await driver.page.getByRole('link', { name: 'Terminar jornada' }).click();
  await driver.page.getByLabel('Kilometraje de llegada').fill('5030');
  await button(driver.page, 'Terminar jornada').click();
  await expect(driver.page.getByText('¿Terminas tu jornada con 5,030 km?')).toBeVisible();
  await button(driver.page, 'Sí, terminar').click();
  const cuadre = driver.page.getByRole('region', { name: 'Tu cuadre' });
  await expect(cuadre.getByRole('row', { name: /Balón 10 kg/ })).toContainText(/3\s*2\s*1/);
  await expect(cuadre).toContainText(`Efectivo a entregar${TOTAL}`);
  await expect(cuadre.getByRole('region', { name: 'Vacíos a entregar' })).toContainText('2');
  await expect(central.page.getByRole('heading', { name: /Por liquidar/ })).toBeVisible();
  await expect(central.page.getByText('La liquida el titular.')).toBeVisible();
  await expect(central.page.getByRole('link', { name: /Liquidar/ })).toHaveCount(0);
  await expect(central.page.getByText(/S\//)).toHaveCount(0);
  await expect(
    owner.page.getByRole('link', { name: `Liquidar la jornada de ${name}` }),
  ).toBeVisible();
  expect(await readDocument(`distributors/${shop.id}/shifts/${shiftId}`)).toMatchObject({
    status: 'closing',
    endOdometerKm: 5030,
    soldLoad: { p00: 2 },
  });

  // 8. The owner settles with a difference of S/ 3.00: the note is required.
  await owner.page.getByRole('link', { name: `Liquidar la jornada de ${name}` }).click();
  await owner.page.getByLabel('Llenos devueltos').fill('1');
  await owner.page.getByLabel('Vacíos recibidos').fill('2');
  await owner.page.getByLabel('Efectivo recibido').fill('45');
  await expect(owner.page.getByText('Esperado S/ 48.00')).toBeVisible();
  await expect(owner.page.getByText('Faltan S/ 3.00')).toBeVisible();
  await button(owner.page, 'Liquidar jornada').click();
  await expect(owner.page.getByText('Hay una diferencia: cuenta por qué.')).toBeVisible();
  await owner.page.getByLabel('Nota de la diferencia').fill('Faltaron 3 soles: vuelto mal dado.');
  await button(owner.page, 'Liquidar jornada').click();
  await expect(owner.page.getByText(/Vuelven a planta 1 llenos y 2 vacíos/)).toBeVisible();
  await button(owner.page, /^Liquidar$/).click();
  await expect(owner.page.getByText(/^Liquidada el/)).toBeVisible();
  await expect(owner.page.getByText('Faltan S/ 3.00')).toBeVisible();

  // The stock squares: 40 full at the start = 38 full now + 2 delivered; the 2 empties are back.
  const stock = await readDocument(`distributors/${shop.id}/plantStock/p00`);
  expect(stock).toMatchObject({ full: 38, empty: 12 });
  const sold = (await readDocument(`distributors/${shop.id}/shifts/${shiftId}`))
    ?.soldLoad as Record<string, number>;
  expect(40).toBe(Number(stock?.full) + sold.p00!);
  expect(await readDocument(`distributors/${shop.id}/shifts/${shiftId}`)).toMatchObject({
    status: 'closed',
  });
  expect(await readDocument(`distributors/${shop.id}/shiftSettlements/${shiftId}`)).toMatchObject({
    expectedCashCents: 4800,
    cashReceivedCents: 4500,
    cashMismatchCents: -300,
    note: 'Faltaron 3 soles: vuelto mal dado.',
    lines: { p00: { returnedFull: 1, expectedFull: 1, emptiesReceived: 2, expectedEmpties: 2 } },
  });
  expect(await readDocument(orderPath(shop, first))).toMatchObject({
    status: 'delivered',
    payment: { method: 'cash', amountCents: 4800, paidWithCents: 5000, changeCents: 200 },
  });
  expect(await readDocument(orderPath(shop, second))).toMatchObject({
    status: 'delivered',
    payment: { method: 'yape', amountCents: 4800 },
  });
  expect(await readDocument(orderPath(shop, third))).toMatchObject({ status: 'cancelled' });
  // One movement for the first 40/10, one for the departure, one for the full back, one for the empties back.
  expect(await countDocuments(`distributors/${shop.id}/stockMovements`)).toBeGreaterThanOrEqual(3);

  // 9. Who reads what after it closed: the dispatcher the shift without money, the driver its settlement.
  await expect(
    central.page.getByRole('region', { name: /Liquidadas/ }).getByText(name),
  ).toBeVisible();
  await expect(central.page.getByText(/S\//)).toHaveCount(0);
  expect(
    await directRead(await tokenOf(central.page), shop.id, `shiftSettlements/${shiftId}`),
  ).toBe(DENIED);
  const settlement = driver.page.getByRole('region', { name: 'Liquidación' });
  await expect(settlement).toContainText('Así quedó la liquidación de tu jornada del');
  await expect(settlement).toContainText('Llenos devueltos: 1 de 1');
  await expect(settlement).toContainText('Vacíos entregados: 2 de 2');
  await expect(settlement).toContainText('Faltan S/ 3.00');
  await expect(settlement).toContainText('Faltaron 3 soles: vuelto mal dado.');
  await driver.page.reload();
  await expect(driver.page.getByRole('region', { name: 'Liquidación' })).toContainText(
    'Faltaron 3 soles: vuelto mal dado.',
  );
  expect(all.flatMap((person) => person.errors)).toEqual([]);
});
