import { expect, type Page } from '@playwright/test';
import { runOncePerActorDevices, test } from '../support/actors';
import { readDocument } from '../support/emulator-admin';
import { orderPath, TOTAL } from '../support/own-shop-orders';
import { arriveWithOrder, secondsSaid, shiftScene } from './shift-street';

test.skip(
  process.env.E2E_EMULATORS !== 'true' || process.env.E2E_ORDERS === 'closed',
  'Needs the seeded emulators with ordering open: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();
test.slow();

// A phone with the wrong time (field-tester, PLAN 5.4): the 30 s are measured against the
// server's stored arrival, the rules against the server's clock. EVERYTHING HERE IS INVENTED.

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });

/** Makes the page believe it is `skewMs` later (or earlier) than the server says. */
async function skewClock(page: Page, skewMs: number) {
  await page.addInitScript((skew) => {
    const Real = Date;
    class Skewed extends Real {
      constructor(...args: unknown[]) {
        if (args.length === 0) super(Real.now() + skew);
        else super(...(args as [number]));
      }
      static override now() {
        return Real.now() + skew;
      }
    }
    window.Date = Skewed as DateConstructor;
  }, skewMs);
  await page.reload();
}

/** The driver, 3 min ahead, arrived and with cash chosen, presses "Entregado" at once. */
async function pressTooSoon(
  actors: Parameters<typeof shiftScene>[0],
  testInfo: Parameters<typeof shiftScene>[1],
) {
  const scene = await shiftScene(actors, testInfo);
  const { page } = scene.driver;
  await skewClock(page, 3 * 60_000);
  await arriveWithOrder(scene);
  await page.getByRole('radio', { name: 'Efectivo' }).click();
  await page.getByRole('button', { name: 'Justo' }).click();
  // By its own clock the wait is long over: the button is open, and pressing is the mistake.
  const charge = button(page, `Entregado · ${TOTAL}`);
  await expect(charge).toBeEnabled();
  await charge.click();
  await expect(button(page, 'Guardando…')).toHaveCount(0, { timeout: 30_000 });
  return { scene, page, charge };
}

test('the phone clock runs 3 min ahead: the server refuses the early "Entregado", nothing is charged, and the same press works once the 30 s are real', async ({
  actors,
}, testInfo) => {
  const { scene, page, charge } = await pressTooSoon(actors, testInfo);
  expect(await readDocument(orderPath(scene.shop, scene.orderId))).toMatchObject({
    status: 'arrived',
  });
  await expect(page.locator('body')).not.toContainText(/FirebaseError|permission-denied/i);
  await page.waitForTimeout(31_000);
  await charge.click();
  await expect(page.getByText(`Entregado. Cobraste ${TOTAL}.`)).toBeVisible({ timeout: 20_000 });
  expect(scene.driver.errors).toEqual([]);
});

test('the phone clock runs 3 min ahead: the refusal says to wait a moment, not that he has no permission', async ({
  actors,
}, testInfo) => {
  // FOUND by field-tester (2026-12-16): the refusal reads "No tienes permiso para hacer esto, o
  // la distribuidora está en solo lectura." Remove test.fail when the screen explains the wait.
  test.fail();
  const { page } = await pressTooSoon(actors, testInfo);
  await expect(page.getByRole('alert').first()).toContainText(/espera|momento|segundos|después/i, {
    timeout: 3_000,
  });
});

test('the phone clock runs 3 min behind: the wait still ends within the 30 s plus a short slack, not minutes', async ({
  actors,
}, testInfo) => {
  // FOUND by field-tester (2026-12-16): the button reads "Entregado en 210 s" (30 + the 180 s the
  // phone is behind) while the server would accept it after 30. Remove test.fail when fixed.
  test.fail();
  const scene = await shiftScene(actors, testInfo);
  const { page } = scene.driver;
  await skewClock(page, -3 * 60_000);
  await arriveWithOrder(scene);

  const said = await secondsSaid(page, /^Entregado en \d+ s$/);
  // A clock 3 min behind would read 30 s + 180 s: the countdown should not make the driver
  // wait for what the server does not ask.
  expect(said).not.toBeNull();
  expect(said as number).toBeLessThanOrEqual(35);
  expect(scene.driver.errors).toEqual([]);
});
