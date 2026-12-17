// What the field specs of the driver's shift share (PLAN 5.3-5.5): the street scene with the
// id of the shift, and the reads of the shift's stored state. EVERYTHING HERE IS INVENTED.
import type { Page, TestInfo } from '@playwright/test';
import type { Actors } from '../support/actors';
import { readDocument } from '../support/emulator-admin';
import type { OwnDistributor } from '../support/own-distributor';
import { carrying } from '../support/own-shop-orders';
import { type StreetScene, streetScene } from './street';
import { backdateArrivalAsAdmin, backdateShiftAsAdmin } from '../../support/emulator';
import { expect } from '@playwright/test';
import { shiftIdOf } from '../support/shift-day';

export const shiftPath = (shop: OwnDistributor, id: string) =>
  `distributors/${shop.id}/shifts/${id}`;
export const PAUSE_WAIT = /Podrás (pausar|reanudar) en (\d+) s\./;

export interface ShiftScene extends StreetScene {
  shiftId: string;
}

/** The street scene, plus the id of the driver's shift (its last change is "just now"). */
export async function shiftScene(actors: Actors, testInfo: TestInfo): Promise<ShiftScene> {
  const scene = await streetScene(actors, testInfo);
  return { ...scene, shiftId: await shiftIdOf(scene.shop, 'uno') };
}

/** The status the server holds for the shift. */
export async function storedShiftStatus(scene: ShiftScene): Promise<unknown> {
  return (await readDocument(shiftPath(scene.shop, scene.shiftId)))?.status;
}

/** Skips the 10 s pace between changes of the shift (rules bypassed). */
export async function skipPausePace(scene: ShiftScene): Promise<void> {
  await backdateShiftAsAdmin(scene.shop.id, scene.shiftId);
}

/** Takes the order to "Llegaste": the order of the scene accepted, started and arrived. */
export async function arriveWithOrder(scene: ShiftScene): Promise<void> {
  const { page } = scene.driver;
  await page
    .getByRole('button', { name: /^Aceptar/ })
    .first()
    .click();
  await expect(carrying(page, 'Por salir')).toBeVisible();
  await page.getByRole('button', { name: 'Voy en camino' }).click();
  await expect(carrying(page, 'En camino')).toBeVisible();
  await page.getByRole('button', { name: 'Llegué' }).click();
  await expect(carrying(page, 'Llegaste')).toBeVisible();
}

/** Moves the arrival back so that `left` seconds of the 30 are still to wait. */
export async function arrivedSecondsAgo(scene: ShiftScene, ago: number): Promise<void> {
  await backdateArrivalAsAdmin(scene.shop.id, scene.orderId, ago);
}

/** The seconds a "Podrás ... en N s." line or an "Entregado en N s" button still says. */
export async function secondsSaid(page: Page, text: RegExp): Promise<number | null> {
  const found = await page
    .getByText(text)
    .first()
    .textContent({ timeout: 2_000 })
    .catch(() => null);
  const match = found?.match(/(\d+) s/);
  return match ? Number(match[1]) : null;
}
