// Quality (testing-strategy §7): axe on the screens of phase 5, at 390 and 1440 px, light and
// dark: the driver paused and waiting its 30 s, the form to end the shift with its question and
// its cuadre, the owner's settlement (odometer group open, the question, the result) and the
// list of settled shifts, and the customer's Yape line and the paid rows once delivered.
import { expect } from '@playwright/test';
import { backdateArrivalAsAdmin } from '../../support/emulator';
import { DESKTOP, runOncePerActorDevices, test } from '../support/actors';
import { expectNoViolationsEverywhere as noViolations } from '../support/axe-looks';
import { driverWorld } from '../support/driver-world';
import { deleteDocument, patchDocument, uniqueTag } from '../support/emulator-admin';
import { NORTE } from '../support/order-fixtures';
import { customerOf, ownShop, sendOrderTo, staffOf } from '../support/own-shop-orders';
import { openAs, plant } from '../support/plant-walk';
import { writeShift } from '../support/shift-day';
import { staffActions } from '../support/staff-actions';

test.skip(
  process.env.E2E_EMULATORS !== 'true' || process.env.E2E_ORDERS === 'closed',
  'Needs the seeded emulators with ordering open: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();
test.slow();

// Each call of `noViolations` measures four looks. The driver's screens are split in two tests so
// each one has room in its time on a busy runner: together, 24 measures did not fit (CI,
// 2026-12-17: 90 s gone at the last one, nothing stuck).
test('the driver paused and waiting the 30 s after arriving', async ({ actors }, testInfo) => {
  const { driver, actions, orderId } = await driverWorld(actors, testInfo);
  const page = driver.page;
  await page.getByRole('button', { name: 'Pausar jornada' }).click();
  await expect(page.getByRole('button', { name: 'Reanudar' })).toBeVisible();
  await noViolations(page, 'paused');
  await page.getByRole('button', { name: 'Reanudar' }).click();

  expect(await actions.accept(orderId)).toMatchObject({ ok: true });
  expect(await actions.start(orderId)).toMatchObject({ ok: true });
  expect(await actions.arrive(orderId)).toMatchObject({ ok: true });
  await page.reload();
  await page.getByRole('radio', { name: 'Efectivo' }).click();
  await page.getByRole('button', { name: 'Justo' }).click();
  await expect(page.getByRole('button', { name: /^Entregado en \d+ s$/ })).toBeVisible();
  await noViolations(page, 'arrived, waiting 30 s');
});

test('the driver ends the shift, reads the cuadre and then the settlement', async ({
  actors,
}, testInfo) => {
  const { driver, actions, orderId, shiftId } = await driverWorld(actors, testInfo);
  const page = driver.page;
  expect(await actions.accept(orderId)).toMatchObject({ ok: true });
  expect(await actions.start(orderId)).toMatchObject({ ok: true });
  expect(await actions.arrive(orderId)).toMatchObject({ ok: true });
  await backdateArrivalAsAdmin(NORTE.id, orderId);
  expect(await actions.deliver(orderId, 4800)).toMatchObject({ ok: true });
  await page.goto('/reparto/jornada');
  const end = page.getByRole('button', { name: 'Terminar jornada' });
  await expect(end).toBeEnabled();
  await noViolations(page, 'end form');
  await page.getByLabel('Kilometraje de llegada').fill('1025');
  await end.click();
  await expect(page.getByText('¿Terminas tu jornada con 1,025 km?')).toBeVisible();
  await noViolations(page, 'end question');
  await page.getByRole('button', { name: 'Sí, terminar' }).click();
  await expect(page.getByRole('region', { name: 'Tu cuadre' })).toBeVisible();
  await noViolations(page, 'cuadre');

  const owner = await actors.openSeed('ownerA');
  const settle = staffActions(owner.page, { uid: owner.user.uid, role: 'owner' });
  try {
    expect(
      await settle.settleShift(shiftId, {
        returnedFull: { p00: 0 },
        emptiesReceived: { p00: 0 },
        cashReceivedCents: 4800,
        note: 'Los balones quedan en la moto para mañana.',
      }),
    ).toMatchObject({ ok: true });
  } finally {
    await deleteDocument(`distributors/${NORTE.id}/vehicleOdometers/v00`);
  }
  await page.reload();
  await expect(page.getByRole('region', { name: 'Liquidación' })).toBeVisible();
  await noViolations(page, 'settlement read by the driver');
});

test('the owner settles: the form, the odometer group open, the question, the result and Liquidadas', async ({
  actors,
}, testInfo) => {
  const shop = await plant(uniqueTag(testInfo));
  const shiftId = await writeShift(shop, 'reparto', 'closing', { endOdometerKm: 1990 });
  const owner = await openAs(actors, shop, 'titular', DESKTOP);
  const page = owner.page;
  await page.goto('/central/jornadas');
  await expect(page.getByRole('link', { name: /Liquidar la jornada de/ })).toBeVisible();
  await noViolations(page, 'shifts list, one to settle');
  await page.goto(`/central/jornadas/${shiftId}`);
  await page.getByLabel('Llenos devueltos').fill('2');
  await page.getByLabel('Vacíos recibidos').fill('0');
  await page.getByLabel('Efectivo recibido').fill('0');
  await noViolations(page, 'settlement form');
  await page.getByRole('button', { name: 'Corregir kilometraje (solo si está mal)' }).click();
  await page.getByLabel('Kilometraje de llegada').fill('2001');
  await expect(page.getByText(/no puede sumar más de 1,000 km/)).toBeVisible();
  await noViolations(page, 'settlement form, odometer group open with an error');
  await page.getByLabel('Kilometraje de llegada').fill('1030');
  await page.getByRole('button', { name: 'Liquidar jornada' }).click();
  await page.getByLabel('Nota de la diferencia (obligatoria)').fill('Un lleno volvió dañado.');
  await page.getByRole('button', { name: 'Liquidar jornada' }).click();
  await expect(page.getByText('¿Liquidar la jornada?')).toBeVisible();
  await noViolations(page, 'settlement confirm panel');
  await page.getByRole('button', { name: /^Liquidar$/ }).click();
  await expect(page.getByText(/^Liquidada el/)).toBeVisible();
  await noViolations(page, 'settled shift');
  await page.goto('/central/jornadas');
  await expect(page.getByRole('region', { name: /Liquidadas/ })).toBeVisible();
  await noViolations(page, 'Liquidadas list');
});

test('the customer: the Yape line on the way and the paid rows once delivered', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  await patchDocument(`distributors/${shop.id}`, { yapePlinPhone: '900000096' });
  await writeShift(shop, 'uno', 'approved');
  const { actor: customer } = await customerOf(actors, shop, testInfo);
  const orderId = await sendOrderTo(customer.page, shop);
  await expect(customer.page.getByText('Paga con Yape o Plin: 900 000 096')).toBeVisible();
  await noViolations(customer.page, 'customer, Yape line');

  const driver = await staffOf(actors, shop, 'uno', '/reparto');
  const act = staffActions(driver.page, { uid: shop.person('uno').uid, role: 'driver' }, shop.id);
  expect((await act.accept(orderId)).ok).toBe(true);
  expect((await act.start(orderId)).ok).toBe(true);
  expect((await act.arrive(orderId)).ok).toBe(true);
  await backdateArrivalAsAdmin(shop.id, orderId);
  expect((await act.deliver(orderId, 5000)).ok).toBe(true);
  await customer.page.reload();
  await expect(customer.page.getByRole('region', { name: 'Pago' })).toBeVisible();
  await noViolations(customer.page, 'customer, delivered with paid rows');
});
