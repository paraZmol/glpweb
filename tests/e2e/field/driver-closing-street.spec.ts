import { expect, type Page } from '@playwright/test';
import { backdateArrivalAsAdmin } from '../../support/emulator';
import { runOncePerActorDevices, test } from '../support/actors';
import { readDocument } from '../support/emulator-admin';
import { TOTAL } from '../support/own-shop-orders';
import { loseAnswerOfNextCommit, loseSignalOnNextWrite, restoreSignal, slowThreeG } from './street';
import { arriveWithOrder, type ShiftScene, shiftScene, storedShiftStatus } from './shift-street';

test.skip(
  process.env.E2E_EMULATORS !== 'true' || process.env.E2E_ORDERS === 'closed',
  'Needs the seeded emulators with ordering open: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();
test.slow();

// Field conditions of the end of the shift and of the driver's "cuadre" (field-tester, PLAN 5.5):
// the signal that goes, the reload in the middle, a slow phone. EVERYTHING HERE IS INVENTED.

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const cuadre = (page: Page) => page.getByRole('region', { name: 'Tu cuadre' });
const OFFLINE_END = 'Sin conexión: para terminar la jornada necesitas internet.';

/** On the end-of-shift screen with the arrival odometer typed and the confirmation asked. */
async function askToEnd(page: Page, km = '1025') {
  await page.goto('/reparto/jornada');
  await expect(page.getByLabel('Kilometraje de llegada')).toBeVisible();
  await page.getByLabel('Kilometraje de llegada').fill(km);
  await button(page, 'Terminar jornada').click();
  await expect(page.getByText('¿Terminas tu jornada con 1,025 km?')).toBeVisible();
}

/** The order of the scene taken, arrived and delivered in cash from the phone. */
async function deliverTheOrder(scene: ShiftScene) {
  const { page } = scene.driver;
  await arriveWithOrder(scene);
  await backdateArrivalAsAdmin(scene.shop.id, scene.orderId);
  await page.getByRole('radio', { name: 'Efectivo' }).click();
  await page.getByRole('button', { name: 'Justo' }).click();
  await button(page, `Entregado · ${TOTAL}`).click();
  await expect(page.getByText(`Entregado. Cobraste ${TOTAL}.`)).toBeVisible();
}

test('the end-of-shift form without signal says why it waits, keeps what was typed and finishes when the signal is back', async ({
  actors,
}, testInfo) => {
  const scene = await shiftScene(actors, testInfo);
  const { page, context } = scene.driver;
  await page.goto('/reparto/jornada');
  await page.getByLabel('Kilometraje de llegada').fill('1025');
  await expect(button(page, 'Terminar jornada')).toBeEnabled();

  await context.setOffline(true);
  await expect(page.getByText(OFFLINE_END)).toBeVisible();
  await expect(button(page, 'Terminar jornada')).toBeDisabled();
  await expect(page.getByLabel('Kilometraje de llegada')).toHaveValue('1025');
  await context.setOffline(false);
  await expect(button(page, 'Terminar jornada')).toBeEnabled();
  await button(page, 'Terminar jornada').click();

  // The confirmation is open when the signal goes: "Sí, terminar" waits, nothing is sent.
  await context.setOffline(true);
  await expect(button(page, 'Sí, terminar')).toBeDisabled();
  await expect(page.getByText(OFFLINE_END)).toBeVisible();
  expect(await storedShiftStatus(scene)).toBe('approved');
  await context.setOffline(false);
  await expect(button(page, 'Sí, terminar')).toBeEnabled();
  await button(page, 'Sí, terminar').click();
  await expect(cuadre(page)).toBeVisible();
  expect(await storedShiftStatus(scene)).toBe('closing');
  expect(scene.driver.errors).toEqual([]);
});

test('the signal drops right as the driver confirms "Sí, terminar": no endless spinner, one valid state, and he can ask again', async ({
  actors,
}, testInfo) => {
  const scene = await shiftScene(actors, testInfo);
  const { page, context } = scene.driver;
  await askToEnd(page);
  await loseSignalOnNextWrite(context);

  await button(page, 'Sí, terminar').click();

  await expect(button(page, 'Guardando…')).toHaveCount(0, { timeout: 45_000 });
  await expect(page.getByText(/conexión|internet/i).first()).toBeVisible();
  await expect(page.locator('body')).not.toContainText(/FirebaseError|unavailable|deadline/i);
  await restoreSignal(context);
  expect(['approved', 'closing']).toContain(await storedShiftStatus(scene));
  // The odometer he typed is still there to send again, or the cuadre is already on screen.
  if ((await storedShiftStatus(scene)) === 'approved') {
    await expect(page.getByLabel('Kilometraje de llegada')).toHaveValue('1025');
    await button(page, 'Terminar jornada').click();
    await button(page, 'Sí, terminar').click();
  }
  await expect(cuadre(page)).toBeVisible({ timeout: 30_000 });
  expect(await readDocument(`distributors/${scene.shop.id}/shifts/${scene.shiftId}`)).toMatchObject(
    { status: 'closing', endOdometerKm: 1025 },
  );
  expect(scene.driver.errors).toEqual([]);
});

test('the end reaches the server but the answer is lost: the screen ends up on the cuadre, never asking to end twice', async ({
  actors,
}, testInfo) => {
  const scene = await shiftScene(actors, testInfo);
  const { page, context } = scene.driver;
  await askToEnd(page);
  await loseAnswerOfNextCommit(context);

  await button(page, 'Sí, terminar').click();
  await expect(button(page, 'Guardando…')).toHaveCount(0, { timeout: 45_000 });
  await expect.poll(() => storedShiftStatus(scene)).toBe('closing');
  await restoreSignal(context);

  await expect(cuadre(page)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByLabel('Kilometraje de llegada')).toHaveCount(0);
  expect(scene.driver.errors).toEqual([]);
});

test('a reload in the middle of the end: the open confirmation goes back to the form, and a closing shift reopens on its cuadre', async ({
  actors,
}, testInfo) => {
  const scene = await shiftScene(actors, testInfo);
  const { page } = scene.driver;
  await askToEnd(page);

  await page.reload();

  // Nothing was sent: the shift runs and the form is empty, not half-ended.
  await expect(page.getByLabel('Kilometraje de llegada')).toHaveValue('');
  expect(await storedShiftStatus(scene)).toBe('approved');
  await page.getByLabel('Kilometraje de llegada').fill('1025');
  await button(page, 'Terminar jornada').click();
  await button(page, 'Sí, terminar').click();
  await expect(cuadre(page)).toBeVisible();

  await page.reload();
  await expect(cuadre(page)).toBeVisible();
  await expect(page.getByText('Por liquidar', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Kilometraje de llegada')).toHaveCount(0);
  await page.goto('/reparto');
  await page.goto('/reparto/jornada');
  await expect(cuadre(page)).toBeVisible();
  expect(scene.driver.errors).toEqual([]);
});

test('the cuadre without signal: what was read stays, a screen opened offline says it cannot calculate and recovers by itself', async ({
  actors,
}, testInfo) => {
  const scene = await shiftScene(actors, testInfo);
  const { page, context } = scene.driver;
  await deliverTheOrder(scene);
  await askToEnd(page);
  await button(page, 'Sí, terminar').click();
  await expect(cuadre(page)).toContainText(`Efectivo a entregar${TOTAL}`);

  // The signal goes with the cuadre on screen: it stays readable.
  await context.setOffline(true);
  await expect(cuadre(page)).toContainText(`Efectivo a entregar${TOTAL}`);

  // He moves away and comes back inside the app with no signal: never a blank screen.
  await page
    .getByRole('link', { name: /Pedidos|Reparto/ })
    .first()
    .click();
  await page
    .getByRole('link', { name: /Jornada/ })
    .first()
    .click();
  const calculated = cuadre(page);
  const failed = page.getByText('No pudimos calcular tu cuadre.');
  await expect(calculated.or(failed)).toBeVisible({ timeout: 20_000 });
  testInfo.annotations.push({
    type: 'offline-cuadre',
    description: (await failed.isVisible()) ? 'error with retry' : 'cuadre from cache',
  });
  await context.setOffline(false);
  await expect(calculated).toBeVisible({ timeout: 30_000 });
  await expect(calculated).toContainText(`Efectivo a entregar${TOTAL}`);
  expect(scene.driver.errors).toEqual([]);
});

test('slow 3G, a phone four times slower and 360 x 640: the cuadre shows a skeleton, then reads without sideways scroll', async ({
  actors,
}, testInfo) => {
  // The waits below allow 60 to 90 s on this network: the 90 s of a test cannot hold them.
  test.setTimeout(240_000);
  const scene = await shiftScene(actors, testInfo);
  const { page, context } = scene.driver;
  await deliverTheOrder(scene);
  await askToEnd(page);
  await button(page, 'Sí, terminar').click();
  await expect(cuadre(page)).toBeVisible();
  await page.setViewportSize({ width: 360, height: 640 });
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const net = await slowThreeG(context, page);

  await page.reload();

  // While it loads the page keeps its shape: a skeleton or the cuadre, never an empty body.
  await expect(
    page
      .getByText('Calculando tu cuadre')
      .or(page.getByRole('heading', { level: 1, name: 'Tu jornada.' })),
  ).toBeVisible({ timeout: 60_000 });
  await expect(cuadre(page)).toBeVisible({ timeout: 90_000 });
  await net.off();
  await expect(cuadre(page)).toContainText(`Efectivo a entregar${TOTAL}`);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  expect(scene.driver.errors).toEqual([]);
});
