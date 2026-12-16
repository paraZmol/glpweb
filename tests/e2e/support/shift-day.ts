// What the day-of-work flows of phase 5 share: a distributor with its stock, the driver asking to
// leave and the office letting it out through the real screens, and the driver's delivery on its
// phone. EVERYTHING HERE IS INVENTED.
import { expect, type Page } from '@playwright/test';
import { patchDocument, readDocument, uniqueTag, writeDocument } from './emulator-admin';
import { h1 } from './own-shop-orders';
import type { OwnDistributor } from './own-distributor';
import { plant } from './plant-walk';

export const YAPE_PHONE = '900000096';
export const REFILL = 4800;
export const TOTAL = 'S/ 48.00';
export const PAUSED = 'Estás en pausa: no recibes pedidos nuevos. Terminas el que llevas.';

export const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });

/** The plant of the plant-walk (40 full, 10 empty, S/ 48 refill) without the promotion, with Yape. */
export async function dayShop(testInfo: Parameters<typeof uniqueTag>[0]): Promise<OwnDistributor> {
  const shop = await plant(uniqueTag(testInfo));
  await patchDocument(`distributors/${shop.id}/promotions/o00`, { active: false });
  await patchDocument(`distributors/${shop.id}`, { yapePlinPhone: YAPE_PHONE });
  return shop;
}

/** A shift of the driver `key` written as the rules would leave it (no screen involved). */
export async function writeShift(
  shop: OwnDistributor,
  key: string,
  status: 'approved' | 'closing',
  extra: Record<string, unknown> = {},
  suffix = '',
): Promise<string> {
  const driver = shop.person(key);
  const now = new Date();
  const shiftId = `E2eShift${shop.id.replaceAll('-', '')}${key}${suffix}`.slice(-20);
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
    endOdometerKm: status === 'closing' ? 1030 : null,
    endedBy: status === 'closing' ? driver.uid : null,
    endedAt: status === 'closing' ? now : null,
    createdAt: now,
    updatedAt: now,
    ...extra,
  });
  await writeDocument(`distributors/${shop.id}/driverShifts/${driver.uid}`, {
    shiftId,
    updatedAt: now,
  });
  return shiftId;
}

/** The driver asks to leave from its phone with `load` cylinders and `km` on the odometer. */
export async function askToLeave(driver: Page, load: string, km: string): Promise<void> {
  await driver.getByRole('link', { name: 'Abrir jornada' }).first().click();
  await driver.getByRole('radio', { name: /Moto roja/ }).click();
  await driver.getByLabel('Balón 10 kg · Marca Uno').fill(load);
  await driver.getByLabel('Kilometraje al salir').fill(km);
  await button(driver, 'Pedir salida').click();
  await expect(
    driver.getByRole('heading', { name: 'Esperando que la central apruebe tu salida.' }),
  ).toBeVisible();
}

/** The id of the shift the driver has open, from its pointer. */
export async function shiftIdOf(shop: OwnDistributor, key: string): Promise<string> {
  const pointer = await readDocument(
    `distributors/${shop.id}/driverShifts/${shop.person(key).uid}`,
  );
  return String(pointer?.shiftId);
}

/** The driver collects and delivers; the test moved the arrival back so the wait of 30 s is over. */
export async function collectAndDeliver(
  driver: Page,
  how: { method: 'Efectivo'; paidWith: string; change: string } | { method: 'Yape' },
): Promise<void> {
  await driver.getByRole('radio', { name: how.method }).click();
  if (how.method === 'Efectivo') {
    await driver.getByLabel('¿Con cuánto pagó?').fill(how.paidWith);
    await expect(driver.getByText(`Vuelto: ${how.change}`)).toBeVisible();
  } else {
    await expect(driver.getByText(/Yape o Plin al 900 000 096/)).toBeVisible();
  }
  const deliver = button(driver, `Entregado · ${TOTAL}`);
  await expect(deliver).toBeEnabled({ timeout: 40_000 });
  await deliver.click();
  await expect(driver.getByText(`Entregado. Cobraste ${TOTAL}.`)).toBeVisible();
}

export { h1 };
