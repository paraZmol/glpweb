import { expect, type Page } from '@playwright/test';
import { runOncePerActorDevices, test } from '../support/actors';
import { driverWorld } from '../support/driver-world';
import { deleteDocument, readDocument } from '../support/emulator-admin';
import { untilListening } from '../support/firestore-reads';
import { NORTE } from '../support/order-fixtures';
import { staffActions } from '../support/staff-actions';

test.skip(
  process.env.E2E_EMULATORS !== 'true' || process.env.E2E_ORDERS === 'closed',
  'Needs the seeded emulators with ordering open: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();
// Several people, each loading the app cold; one test waits out the real 30 s.
test.slow();

// PLAN 5.3–5.5 from the driver's screens: pause and resume, the 30 s between "Ya llegué" and
// "Entregado", ending the shift with its "cuadre", and reading the owner's settlement (the owner
// settles through the repository: that screen is another branch).

const TOTAL = 'S/ 48.00';
const PAUSED = 'Estás en pausa: no recibes pedidos nuevos. Terminas el que llevas.';
const WAIT = 'Marca la entrega cuando el cliente ya tenga su balón.';
const CARRYING = 'Termina o devuelve tu pedido antes de cerrar la jornada.';
const carrying = (page: Page, step: string) => page.getByText(`Pedido · ${step}`, { exact: true });
const pendingList = (page: Page) => page.getByRole('region', { name: 'Pedidos por tomar' });
const shiftPath = (id: string) => `distributors/${NORTE.id}/shifts/${id}`;

test('a paused driver gets no new orders, keeps the one in hand, and resumes', async ({
  actors,
}, testInfo) => {
  // PLAN 5.3, avisos-pedidos §9.5
  const { driver, actions, orderId, shiftId } = await driverWorld(actors, testInfo);
  const page = driver.page;
  await expect(pendingList(page)).toBeVisible();

  await page.getByRole('button', { name: 'Pausar jornada' }).click();
  await expect(page.getByText(PAUSED)).toBeVisible();
  await expect(pendingList(page)).toHaveCount(0);
  expect((await readDocument(shiftPath(shiftId)))?.status).toBe('paused');
  // Paused, the repository refuses to give it an order: no new orders, whoever asks.
  expect(await actions.accept(orderId)).toMatchObject({ ok: false });

  await page.getByRole('button', { name: 'Reanudar' }).click();
  await expect(page.getByText(PAUSED)).toHaveCount(0);
  await expect(pendingList(page).locator('article').first()).toContainText(TOTAL);
  expect(await actions.accept(orderId)).toMatchObject({ ok: true });
  await expect(carrying(page, 'Por salir')).toBeVisible();

  // Paused with an order in hand: the order stays, and it moves on.
  await page.getByRole('button', { name: 'Pausar jornada' }).click();
  await expect(page.getByText(PAUSED)).toBeVisible();
  await expect(carrying(page, 'Por salir')).toBeVisible();
  await page.getByRole('button', { name: 'Voy en camino' }).click();
  await expect(carrying(page, 'En camino')).toBeVisible();
  expect(driver.errors).toEqual([]);
});

test('"Entregado" counts down 30 s after arriving, also after a reload, and then delivers', async ({
  actors,
}, testInfo) => {
  // PLAN 5.4, avisos-pedidos §9.6: never a refused write, the button waits
  const { driver, actions, orderId } = await driverWorld(actors, testInfo);
  const page = driver.page;
  expect(await actions.accept(orderId)).toMatchObject({ ok: true });
  expect(await actions.start(orderId)).toMatchObject({ ok: true });
  expect(await actions.arrive(orderId)).toMatchObject({ ok: true });
  await expect(carrying(page, 'Llegaste')).toBeVisible();
  const deliver = page.getByRole('button', { name: `Entregado · ${TOTAL}` });
  await page.getByRole('radio', { name: 'Efectivo' }).click();
  await page.getByRole('button', { name: 'Justo' }).click();
  await expect(page.getByText(WAIT)).toBeVisible();
  await expect(page.getByRole('timer')).toContainText(/Se activa en \d+ s\./);
  const waiting = page.getByRole('button', { name: /^Entregado en \d+ s$/ });
  await expect(waiting).toBeDisabled();

  await page.reload();
  await expect(carrying(page, 'Llegaste')).toBeVisible();
  await expect(page.getByText(WAIT)).toBeVisible();
  await page.getByRole('radio', { name: 'Efectivo' }).click();
  await page.getByRole('button', { name: 'Justo' }).click();

  await expect(deliver).toBeEnabled({ timeout: 40_000 });
  await expect(page.getByText(WAIT)).toHaveCount(0);
  // Said once, politely, when the wait runs out (a hidden live line, never every second).
  await expect(page.getByText('Ya puedes marcar la entrega')).toBeAttached();
  await deliver.click();
  await expect(page.getByText(`Entregado. Cobraste ${TOTAL}.`)).toBeVisible();
  expect((await readDocument(`distributors/${NORTE.id}/orders/${orderId}`))?.status).toBe(
    'delivered',
  );
  expect(driver.errors).toEqual([]);
});

test('the driver ends the shift with the arrival odometer, reads the cuadre and, once settled, the settlement', async ({
  actors,
}, testInfo) => {
  // PLAN 5.5, avisos-pedidos §9.6 and §9.8
  const { driver, driverReads, actions, orderId, shiftId } = await driverWorld(actors, testInfo);
  const page = driver.page;
  expect(await actions.accept(orderId)).toMatchObject({ ok: true });
  await page.getByRole('link', { name: 'Terminar jornada' }).click();
  await expect(page.getByText(CARRYING)).toBeVisible();
  const end = page.getByRole('button', { name: 'Terminar jornada' });
  await expect(end).toBeDisabled();
  // This screen listens to the order in hand anew: it has to be up before the order moves on.
  await untilListening(driverReads, '"onTheWay"');

  expect(await actions.start(orderId)).toMatchObject({ ok: true });
  expect(await actions.arrive(orderId)).toMatchObject({ ok: true });
  expect(await actions.deliver(orderId, 4800)).toMatchObject({ ok: true });
  // The order in hand is followed live: once delivered, the shift can end.
  await expect(page.getByText(CARRYING)).toHaveCount(0);
  await expect(end).toBeEnabled();

  const odometer = page.getByLabel('Kilometraje de llegada');
  await odometer.fill('999');
  await end.click();
  await expect(
    page.getByText('El kilometraje de llegada no puede ser menor que el de salida.'),
  ).toBeVisible();
  await odometer.fill('1025');
  await end.click();
  await expect(page.getByText('¿Terminas tu jornada con 1,025 km?')).toBeVisible();
  await page.getByRole('button', { name: 'Sí, terminar' }).click();

  const cuadre = page.getByRole('region', { name: 'Tu cuadre' });
  await expect(page.getByText('Por liquidar', { exact: true })).toBeVisible();
  await expect(cuadre.getByRole('row', { name: /Balón 10 kg/ })).toContainText(/6\s*1\s*5/);
  await expect(cuadre).toContainText(`Efectivo a entregar${TOTAL}`);
  await expect(cuadre.getByRole('region', { name: 'Vacíos a entregar' })).toContainText('1');
  expect(await readDocument(shiftPath(shiftId))).toMatchObject({
    status: 'closing',
    endOdometerKm: 1025,
  });

  // The owner settles: nothing came back to the plant, so the seeded stock does not move.
  const owner = await actors.openSeed('ownerA');
  const settle = staffActions(owner.page, { uid: owner.user.uid, role: 'owner' });
  try {
    const settled = await settle.settleShift(shiftId, {
      returnedFull: { p00: 0 },
      emptiesReceived: { p00: 0 },
      cashReceivedCents: 4800,
      note: 'Los balones quedan en la moto para mañana.',
    });
    expect(settled).toMatchObject({ ok: true });
  } finally {
    // The settlement records the vehicle's odometer: other tests open shifts on that vehicle.
    await deleteDocument(`distributors/${NORTE.id}/vehicleOdometers/v00`);
  }

  await page.reload();
  const settlement = page.getByRole('region', { name: 'Liquidación' });
  await expect(settlement).toContainText('Así quedó la liquidación de tu jornada del');
  await expect(settlement).toContainText(`La ven solo ${NORTE.name} (su titular) y tú.`);
  await expect(settlement).toContainText('Llenos devueltos: 0 de 5 · faltan 5');
  await expect(settlement).toContainText('Vacíos entregados: 0 de 1 · faltan 1');
  await expect(settlement).toContainText('Los balones quedan en la moto para mañana.');
  expect([...driver.errors, ...owner.errors]).toEqual([]);
});
