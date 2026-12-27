// role-walker, phase 5 pass (2026-12-16): shift, charge and settlement screens walked as each
// role. What works is covered by office-settlement.spec.ts and shift-end.spec.ts; these are the
// cells that did not hold (matrix §4c), fixed on fase-5/pantallas-reparto and kept as tests.
import { expect, type Page } from '@playwright/test';
import { backdateArrivalAsAdmin } from '../../support/emulator';
import { DESKTOP, PHONE, runOncePerActorDevices, test } from '../support/actors';
import { patchDocument, uniqueAutoId, uniqueTag, writeDocument } from '../support/emulator-admin';
import {
  approveShiftOf,
  customerOf,
  ownShop,
  pendingCards,
  sendOrderTo,
  staffOf,
} from '../support/own-shop-orders';
import { openAs, plant } from '../support/plant-walk';
import { signInAsSeedUser } from '../support/sign-in';
import { staffActions } from '../support/staff-actions';

test.skip(
  process.env.E2E_EMULATORS !== 'true' || process.env.E2E_ORDERS === 'closed',
  'Needs the seeded emulators with ordering open: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();
test.slow();

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });

test('MEDIO: cash short of the total, or absurd, says why', async ({ actors }, testInfo) => {
  // Matrix §2 "Entregar con efectivo menor al total o más de S/ 200 por encima: ve el error en
  // la pantalla". Was: with Efectivo chosen and S/ 40 typed, the hint still said "Elige cómo
  // pagó para entregar"; with S/ 9999 it showed "Vuelto: S/ 9,951.00" as if valid.
  const shop = await ownShop(testInfo);
  await approveShiftOf(shop, 'uno');
  const { actor: customer } = await customerOf(actors, shop, testInfo);
  const orderId = await sendOrderTo(customer.page, shop);
  const driver = await staffOf(actors, shop, 'uno', '/reparto');
  const act = staffActions(driver.page, { uid: shop.person('uno').uid, role: 'driver' }, shop.id);
  // The card is the server's answer: the accept is not written while the list is being set up.
  await expect(pendingCards(driver.page)).toHaveCount(1);
  expect((await act.accept(orderId)).ok).toBe(true);
  expect((await act.start(orderId)).ok).toBe(true);
  expect((await act.arrive(orderId)).ok).toBe(true);
  await backdateArrivalAsAdmin(shop.id, orderId);
  await driver.page.goto('/reparto');
  await driver.page.getByRole('radio', { name: 'Efectivo' }).click();
  const paid = driver.page.locator('input[inputmode="decimal"]');
  await paid.fill('40');
  await expect(button(driver.page, /Entregado/)).toBeDisabled();
  await expect(driver.page.getByText('Elige cómo pagó para entregar')).toHaveCount(0);
  await expect(driver.page.getByText(/no alcanza|menos que el total|falta/i)).toBeVisible();
  await expect(driver.page.getByText('Corrige con cuánto pagó para entregar')).toBeVisible();
  await paid.fill('9999');
  await expect(driver.page.getByText('Vuelto: S/ 9,951.00')).toHaveCount(0);
  await expect(driver.page.getByText(/^Revisa el monto: /)).toBeVisible();
  await expect(button(driver.page, /Entregado/)).toBeDisabled();
  await button(driver.page, 'Justo').click();
  await expect(driver.page.getByText('Vuelto: S/ 0.00')).toBeVisible();
  await expect(button(driver.page, /Entregado/)).toBeEnabled();
});

test('MEDIO: the super admin reviewing a listing reads its Yape/Plin number', async ({
  actors,
}, testInfo) => {
  // Changing the number sends the listing back to review (matrix §2, ficha). Was: the review
  // page ("Ficha pública, como se verá") never listed the number.
  const shop = await plant(uniqueTag(testInfo));
  await patchDocument(`distributors/${shop.id}`, { yapePlinPhone: '900000096' });
  await patchDocument(`distributors/${shop.id}/private/control`, { listingApproved: false });
  const admin = await actors.open(DESKTOP);
  await signInAsSeedUser(admin.page, 'admin');
  await admin.page.goto(`/plataforma/altas/${shop.id}`);
  await expect(admin.page.getByText('Ficha pública, como se verá')).toBeVisible();
  await expect(admin.page.getByText('900 000 096')).toBeVisible();
});

test('BAJO: the driver shift page stops saying "Pides la salida…" once approved', async ({
  actors,
}, testInfo) => {
  // The subtitle of /reparto/jornada describes asking for the exit. Was: shown with the shift
  // approved, paused, by settling and closed, where it is false.
  const shop = await plant(uniqueTag(testInfo));
  const driverAccount = shop.person('reparto');
  const now = new Date();
  const shiftId = uniqueAutoId('E2eShift');
  await writeDocument(`distributors/${shop.id}/shifts/${shiftId}`, {
    driverUid: driverAccount.uid,
    driverName: driverAccount.displayName,
    status: 'approved',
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
    endOdometerKm: null,
    endedBy: null,
    endedAt: null,
    createdAt: now,
    updatedAt: now,
  });
  await writeDocument(`distributors/${shop.id}/driverShifts/${driverAccount.uid}`, {
    shiftId,
    updatedAt: now,
  });
  const driver = await openAs(actors, shop, 'reparto', PHONE);
  await driver.page.goto('/reparto/jornada');
  await expect(driver.page.getByText('Tu jornada está aprobada.')).toBeVisible();
  await expect(driver.page.getByText(/Pides la salida a/)).toHaveCount(0);
});
