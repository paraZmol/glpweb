import { expect, type Page } from '@playwright/test';
import { backdateArrivalAsAdmin } from '../../support/emulator';
import { DESKTOP, PHONE, runOncePerActorDevices, test } from '../support/actors';
import {
  patchDocument,
  readDocument,
  uniqueAutoId,
  uniqueTag,
  writeDocument,
} from '../support/emulator-admin';
import { countFirestoreReads, untilListening } from '../support/firestore-reads';
import type { OwnDistributor } from '../support/own-distributor';
import { customerOf, ownShop, sendOrderTo, staffOf } from '../support/own-shop-orders';
import { DENIED, directRead, openAs, plant, tokenOf } from '../support/plant-walk';
import { signInAs } from '../support/sign-in';
import { staffActions } from '../support/staff-actions';

test.skip(
  process.env.E2E_EMULATORS !== 'true' || process.env.E2E_ORDERS === 'closed',
  'Needs the seeded emulators with ordering open: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();
test.slow();

// PLAN 5.3, 5.4 and 5.5 (user 2026-12-15), docs/legal/avisos-pedidos.md §9.3–§9.5 and §9.7:
// the office pauses and resumes a driver, only the owner settles a shift that came back (the
// dispatcher sees it waits, never its money), and the customer reads where to pay with Yape or
// Plin and, once delivered, how it paid. Each test on its own distributor.

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const PAUSED = 'Estás en pausa: no recibes pedidos nuevos. Terminas el que llevas.';
/** The answer of the question before settling (not the 'Liquidar jornada' that asks it). */
const SETTLE = /^Liquidar$/;

/** A shift of the driver `key` written as the rules would leave it, with its pointer. */
async function shiftOf(
  shop: OwnDistributor,
  key: string,
  status: 'approved' | 'closing',
  endOdometerKm = 1030,
): Promise<string> {
  const driver = shop.person(key);
  const now = new Date();
  const shiftId = uniqueAutoId('E2eShift');
  await writeDocument(`distributors/${shop.id}/shifts/${shiftId}`, {
    driverUid: driver.uid,
    driverName: driver.displayName,
    status,
    vehicle: {
      vehicleId: 'v00',
      kind: 'motorcycle',
      name: 'Moto roja',
      plate: 'RWK-001',
      capacityCylinders: 3,
    },
    helper: null,
    declaredLoad: { p00: 3 },
    approvedLoad: { p00: 3 },
    startOdometerKm: 1000,
    decidedBy: shop.founder.uid,
    decidedAt: now,
    rejectionNote: null,
    currentOrderId: null,
    soldLoad: {},
    lastDeliveredOrderId: null,
    endOdometerKm: status === 'closing' ? endOdometerKm : null,
    endedBy: status === 'closing' ? driver.uid : null,
    endedAt: status === 'closing' ? now : null,
    createdAt: now,
    updatedAt: now,
  });
  await writeDocument(`distributors/${shop.id}/driverShifts/${driver.uid}`, {
    shiftId,
    updatedAt: now,
  });
  return shiftId;
}

/** The owner types what came back: three full cylinders went out and none was delivered. */
async function count(page: Page, full: string, empties: string, cash: string) {
  await page.getByLabel('Llenos devueltos').fill(full);
  await page.getByLabel('Vacíos recibidos').fill(empties);
  await page.getByLabel('Efectivo recibido').fill(cash);
}

test('the owner settles a shift that squares: no note asked, one confirmation, the cylinders back at the plant', async ({
  actors,
}, testInfo) => {
  const shop = await plant(uniqueTag(testInfo));
  const shiftId = await shiftOf(shop, 'reparto', 'closing');
  const owner = await openAs(actors, shop, 'titular', DESKTOP);
  await owner.page.goto('/central/jornadas');
  await owner.page.getByRole('link', { name: /Liquidar la jornada de/ }).click();
  await expect(owner.page.getByText(/Esta liquidación la ven solo tú y/)).toBeVisible();

  await button(owner.page, 'Liquidar jornada').click();
  await expect(owner.page.getByText('Escribe cuántos contaste.').first()).toBeVisible();
  await count(owner.page, '3', '0', '0');
  await expect(owner.page.getByLabel('Nota de la diferencia')).toHaveCount(0);
  await button(owner.page, 'Liquidar jornada').click();
  // Escape is the way back: nothing is settled, the counts stay and so does the place.
  await expect(owner.page.getByRole('group', { name: '¿Liquidar la jornada?' })).toBeFocused();
  await owner.page.keyboard.press('Escape');
  await expect(button(owner.page, 'Liquidar jornada')).toBeFocused();
  await expect(owner.page.getByLabel('Llenos devueltos')).toHaveValue('3');
  expect(await readDocument(`distributors/${shop.id}/shifts/${shiftId}`)).toMatchObject({
    status: 'closing',
  });
  await button(owner.page, 'Liquidar jornada').click();
  await button(owner.page, SETTLE).click();

  await expect(owner.page.getByText(/^Liquidada el/)).toBeVisible();
  await expect(owner.page.getByText('Sin nota: todo cuadró.')).toBeVisible();
  await expect(button(owner.page, 'Liquidar jornada')).toHaveCount(0);
  expect(await readDocument(`distributors/${shop.id}/shifts/${shiftId}`)).toMatchObject({
    status: 'closed',
  });
  expect(await readDocument(`distributors/${shop.id}/plantStock/p00`)).toMatchObject({ full: 43 });
  expect(owner.errors).toEqual([]);
});

test('with a mismatch the note is required; the dispatcher sees the shift waits but no money, no settling and no settlement', async ({
  actors,
}, testInfo) => {
  const shop = await plant(uniqueTag(testInfo));
  const shiftId = await shiftOf(shop, 'reparto', 'closing');
  const path = `/central/jornadas/${shiftId}`;
  const central = await openAs(actors, shop, 'central', DESKTOP);
  await central.page.goto('/central/jornadas');
  await expect(central.page.getByRole('heading', { name: /Por liquidar/ })).toBeVisible();
  await expect(central.page.getByText('La liquida el titular.')).toBeVisible();
  await expect(central.page.getByRole('link', { name: /Liquidar/ })).toHaveCount(0);
  await central.page.goto(path);
  await expect(
    central.page.getByText(/aquí no se muestran el efectivo ni la liquidación/),
  ).toBeVisible();
  await expect(button(central.page, 'Liquidar jornada')).toHaveCount(0);
  await expect(central.page.getByText(/S\//)).toHaveCount(0);

  const owner = await openAs(actors, shop, 'titular', DESKTOP);
  await owner.page.goto(path);
  await count(owner.page, '2', '0', '0');
  await expect(owner.page.getByText('Falta 1')).toBeVisible();
  await button(owner.page, 'Liquidar jornada').click();
  await expect(owner.page.getByText('Hay una diferencia: cuenta por qué.')).toBeVisible();
  await expect(button(owner.page, SETTLE)).toHaveCount(0);
  // Only the note is missing: the focus goes to it.
  await expect(owner.page.getByLabel('Nota de la diferencia (obligatoria)')).toBeFocused();
  await owner.page
    .getByLabel('Nota de la diferencia')
    .fill('Un lleno volvió con la válvula dañada.');
  await button(owner.page, 'Liquidar jornada').click();
  await expect(owner.page.getByText('¿Liquidar la jornada?')).toBeVisible();
  await expect(owner.page.getByText('Falta 1 lleno', { exact: true })).toBeVisible();
  await button(owner.page, SETTLE).click();
  await expect(owner.page.getByText(/^Liquidada el/)).toBeVisible();
  await expect(owner.page.getByText('Un lleno volvió con la válvula dañada.')).toBeVisible();
  expect(await readDocument(`distributors/${shop.id}/shiftSettlements/${shiftId}`)).toMatchObject({
    note: 'Un lleno volvió con la válvula dañada.',
  });

  // Closed: the dispatcher is told who reads it, and the rules refuse it the settlement.
  await central.page.goto(path);
  await expect(central.page.getByText(/Su liquidación la ven solo el titular/)).toBeVisible();
  expect(
    await directRead(await tokenOf(central.page), shop.id, `shiftSettlements/${shiftId}`),
  ).toBe(DENIED);
  expect([...central.errors, ...owner.errors]).toEqual([]);
});

test('the dispatcher pauses a driver (saying what it costs) and resumes it: the driver reads each state live', async ({
  actors,
}, testInfo) => {
  const shop = await plant(uniqueTag(testInfo));
  const shiftId = await shiftOf(shop, 'reparto', 'approved');
  const name = shop.person('reparto').displayName;
  const central = await openAs(actors, shop, 'central', DESKTOP);
  const driver = await actors.open(PHONE);
  const driverReads = await countFirestoreReads(driver.page);
  await signInAs(driver.page, shop.person('reparto'), '/reparto');
  await expect(button(driver.page, 'Pausar jornada')).toBeVisible();
  await central.page.goto('/central/jornadas');

  // The shift was written just now: the rules want some seconds between two changes, and the
  // button waits them out (PAUSE_TOGGLE_MIN_SECONDS) instead of being refused.
  await button(central.page, `Pausar a ${name}`).click();
  await expect(
    central.page.getByText(
      `${name} dejará de recibir pedidos nuevos hasta que se reanude. Termina el pedido que lleva.`,
    ),
  ).toBeVisible();
  await untilListening(driverReads, `/shifts/${shiftId}`);
  await button(central.page, 'Pausar jornada').click();
  await expect(button(central.page, `Reanudar a ${name}`)).toBeVisible();
  expect(await readDocument(`distributors/${shop.id}/shifts/${shiftId}`)).toMatchObject({
    status: 'paused',
  });
  // PLAN §11 2026-12-16: the driver listens to its open shift, no reload.
  await expect(driver.page.getByText(PAUSED)).toBeVisible();
  await expect(button(driver.page, 'Reanudar')).toBeVisible();

  await expect(central.page.getByText(/· \d+ s/)).toBeVisible();
  await expect(button(central.page, `Reanudar a ${name}`)).toBeDisabled();
  await button(central.page, `Reanudar a ${name}`).click();
  await expect(button(central.page, `Pausar a ${name}`)).toBeVisible();
  await expect(driver.page.getByText(PAUSED)).toHaveCount(0);
  await expect(button(driver.page, 'Pausar jornada')).toBeVisible();
  expect([...central.errors, ...driver.errors]).toEqual([]);
});

test("the owner corrects an inflated arrival odometer, the vehicle's next shift opens from the real one, and both see it in Liquidadas", async ({
  actors,
}, testInfo) => {
  // PLAN §11 2026-12-15 and 2026-12-16, avisos-pedidos §9.6
  const shop = await plant(uniqueTag(testInfo));
  const shiftId = await shiftOf(shop, 'reparto', 'closing', 1990);
  const name = shop.person('reparto').displayName;
  const owner = await openAs(actors, shop, 'titular', DESKTOP);
  await owner.page.goto(`/central/jornadas/${shiftId}`);
  await count(owner.page, '3', '0', '0');
  // The odometers are folded, last: corrected only when wrong.
  await expect(
    owner.page.getByText('Salida 1,000 km · llegada 1,990 km · recorrió 990 km'),
  ).toBeVisible();
  await button(owner.page, 'Corregir kilometraje (solo si está mal)').click();
  const arrival = owner.page.getByLabel('Kilometraje de llegada');
  await expect(arrival).toHaveValue('1990');
  await expect(owner.page.getByText('Declaró 1,990 km')).toBeVisible();
  await arrival.fill('2001');
  await expect(
    owner.page.getByText(
      'Una jornada no puede sumar más de 1,000 km: revisa el kilometraje de llegada.',
    ),
  ).toBeVisible();
  await arrival.fill('1030');
  await expect(owner.page.getByText('Corregido: antes 1,990 km')).toBeVisible();
  await button(owner.page, 'Liquidar jornada').click();
  await expect(
    owner.page.getByText('Con el kilometraje corregido: salida 1,000 km, llegada 1,030 km.'),
  ).toBeVisible();
  await button(owner.page, SETTLE).click();

  await expect(owner.page.getByText(/^Liquidada el/)).toBeVisible();
  await expect(owner.page.getByText('Kilometraje corregido')).toBeVisible();
  await expect(owner.page.getByText('declaró 1,990 km')).toBeVisible();
  expect(await readDocument(`distributors/${shop.id}/shiftSettlements/${shiftId}`)).toMatchObject({
    declaredEndOdometerKm: 1990,
    endOdometerKm: 1030,
  });
  expect(await readDocument(`distributors/${shop.id}/vehicleOdometers/v00`)).toMatchObject({
    km: 1030,
  });

  // Liquidadas: the owner opens the settlement; the dispatcher, the shift without its money.
  await owner.page.goto('/central/jornadas');
  const settled = owner.page.getByRole('region', { name: /Liquidadas/ });
  await expect(settled.getByText(name)).toBeVisible();
  await expect(settled).toContainText('recorrió 30 km');
  await settled.getByRole('link', { name: `Ver liquidación de ${name}` }).click();
  await expect(owner.page.getByText(/^Liquidada el/)).toBeVisible();
  const central = await openAs(actors, shop, 'central', DESKTOP);
  await central.page.goto('/central/jornadas');
  const seen = central.page.getByRole('region', { name: /Liquidadas/ });
  await seen.getByRole('link', { name: `Ver jornada de ${name}` }).click();
  await expect(central.page.getByText(/Su liquidación la ven solo el titular/)).toBeVisible();
  await expect(central.page.getByText(/S\//)).toHaveCount(0);

  // The vehicle's next shift leaves from the real km, not from the inflated one.
  const driver = await openAs(actors, shop, 'reparto', PHONE);
  await driver.page.goto('/reparto/jornada');
  await driver.page.getByRole('radio', { name: /Moto roja/ }).click();
  await expect(
    driver.page.getByText('Este vehículo volvió la última vez con 1,030 km.'),
  ).toBeVisible();
  await driver.page.getByLabel('Balón 10 kg · Marca Uno').fill('1');
  await driver.page.getByLabel('Kilometraje al salir').fill('1020');
  await button(driver.page, 'Pedir salida').click();
  await expect(
    driver.page.getByText(
      'El kilometraje de salida no puede ser menor que el de llegada de la última jornada de este vehículo (1,030 km).',
    ),
  ).toBeVisible();
  await driver.page.getByLabel('Kilometraje al salir').fill('1040');
  await button(driver.page, 'Pedir salida').click();
  await expect(
    driver.page.getByRole('heading', { name: 'Esperando que la central apruebe tu salida.' }),
  ).toBeVisible();
  expect([...owner.errors, ...central.errors, ...driver.errors]).toEqual([]);
});

test('the customer reads where to pay with Yape or Plin while the order comes, and how it paid once delivered', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  await patchDocument(`distributors/${shop.id}`, { yapePlinPhone: '900000096' });
  await shiftOf(shop, 'uno', 'approved');
  const { actor: customer } = await customerOf(actors, shop, testInfo);
  const orderId = await sendOrderTo(customer.page, shop);
  await expect(customer.page.getByText('Paga con Yape o Plin: 900 000 096')).toBeVisible();
  await expect(
    customer.page.getByText(
      `El pago va directo a ${shop.name}, no a Hornilla. Confirma el número con el repartidor antes de pagar.`,
    ),
  ).toBeVisible();
  await expect(button(customer.page, 'Copiar número')).toBeVisible();

  const driver = await staffOf(actors, shop, 'uno', '/reparto');
  const act = staffActions(driver.page, { uid: shop.person('uno').uid, role: 'driver' }, shop.id);
  expect((await act.accept(orderId)).ok).toBe(true);
  expect((await act.start(orderId)).ok).toBe(true);
  expect((await act.arrive(orderId)).ok).toBe(true);
  await backdateArrivalAsAdmin(shop.id, orderId);
  expect((await act.deliver(orderId, 5000)).ok).toBe(true);

  await customer.page.reload();
  const paid = customer.page.getByRole('region', { name: 'Pago' });
  await expect(paid).toContainText(/Total\s*S\/ 50\.00/);
  await expect(paid).toContainText(/Pagaste con\s*S\/ 50\.00/);
  await expect(paid).toContainText(/Vuelto\s*S\/ 0\.00/);
  await expect(
    customer.page.getByText(
      `Pide tu comprobante a ${shop.name}. Hornilla no emite boleta ni factura.`,
    ),
  ).toBeVisible();
  await expect(customer.page.getByText(/Paga con Yape/)).toHaveCount(0);
  expect(customer.errors).toEqual([]);
});
