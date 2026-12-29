// Field conditions of the driver with a large text on a small phone (field-tester, PLAN 4.5):
// one notice at a time, the words about the signal said once, and what happens when the signal
// is gone before something has been read. EVERYTHING HERE IS INVENTED.
import { expect, type BrowserContext, type Page } from '@playwright/test';
import { backdateArrivalAsAdmin } from '../../support/emulator';
import { PHONE, runOncePerActorDevices, test } from '../support/actors';
import { carrying, pendingCards, sendOrderTo, TOTAL } from '../support/own-shop-orders';
import { signInAs } from '../support/sign-in';
import { loseSignalOnNextWrite, restoreSignal, SEEN_OFFLINE, streetScene } from './street';

test.skip(
  process.env.E2E_EMULATORS !== 'true' || process.env.E2E_ORDERS === 'closed',
  'Needs the seeded emulators with ordering open: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();
test.slow();

const FIRESTORE = /google\.firestore\.v1\.Firestore\//;
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const toasts = (page: Page) => page.locator('[data-sonner-toast]');
const NO_SHIFT = 'No pudimos cargar tu jornada.';

async function textSize(context: BrowserContext, page: Page, pixels: number) {
  const cdp = await context.newCDPSession(page);
  await cdp.send('Page.enable');
  await cdp.send('Page.setFontSizes', { fontSizes: { standard: pixels, fixed: pixels } });
}

async function toTheDoor(page: Page) {
  await pendingCards(page)
    .first()
    .getByRole('button', { name: /^Aceptar/ })
    .click();
  await expect(carrying(page, 'Por salir')).toBeVisible();
  await button(page, 'Voy en camino').click();
  await expect(carrying(page, 'En camino')).toBeVisible();
  await button(page, 'Llegué').click();
  await expect(carrying(page, 'Llegaste')).toBeVisible();
}

async function payCash(page: Page) {
  await page.getByRole('radio', { name: 'Efectivo' }).click();
  await button(page, 'Justo').click();
}

/**
 * The first request that names `path` finds the signal gone, and so does everything after it
 * until the returned function is called: the signal is lost before that document is read.
 */
async function loseSignalBeforeReading(context: BrowserContext, path: string) {
  let isLost = false;
  await context.route(FIRESTORE, async (route) => {
    const body = decodeURIComponent(route.request().postData() ?? '');
    if (!isLost) {
      if (!body.includes(path)) return route.continue().catch(() => undefined);
      isLost = true;
      await context.setOffline(true);
    }
    return route.abort('internetdisconnected').catch(() => undefined);
  });
  return async () => {
    await context.unroute(FIRESTORE);
    await context.setOffline(false);
  };
}

const sticksOut = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);

for (const [width, height] of [
  [360, 640],
  [390, 844],
] as const) {
  for (const pixels of [16, 20]) {
    test(`${width} x ${height}, text at ${pixels} px: one notice in sight, the signal said once, nothing sticks out`, async ({
      actors,
    }, testInfo) => {
      const { shop, orderId, driver } = await streetScene(actors, testInfo);
      const { page, context } = driver;
      await page.setViewportSize({ width, height });
      await textSize(context, page, pixels);
      await toTheDoor(page);
      // Three steps, three notices: one in sight.
      await expect(page.locator('[data-sonner-toast][data-visible="true"]')).toHaveCount(1);
      await expect(page.locator('[data-sonner-toast][data-visible="true"]')).toContainText(
        'Avisamos que llegaste.',
      );
      await backdateArrivalAsAdmin(shop.id, orderId);
      await payCash(page);
      await expect(page.getByLabel('¿Con cuánto pagó?')).toHaveAttribute('inputmode', 'decimal');
      await context.setOffline(true);
      await expect(page.getByText(SEEN_OFFLINE)).toBeVisible();
      await expect(page.getByText('Sin conexión: mostrando lo último que vimos')).toBeHidden();
      expect(await sticksOut(page)).toBe(false);
      await context.setOffline(false);
      await expect(button(page, `Entregado · ${TOTAL}`)).toBeEnabled({ timeout: 45_000 });
      expect(await sticksOut(page)).toBe(false);
      expect(driver.errors).toEqual([]);
    });
  }
}

test('360 x 640, large text: the signal drops on "Entregado" and the reason stays on screen with the button', async ({
  actors,
}, testInfo) => {
  const { shop, orderId, driver } = await streetScene(actors, testInfo);
  const { page, context } = driver;
  await page.setViewportSize({ width: 360, height: 640 });
  await textSize(context, page, 20);
  await toTheDoor(page);
  await backdateArrivalAsAdmin(shop.id, orderId);
  await payCash(page);
  await loseSignalOnNextWrite(context);

  await button(page, `Entregado · ${TOTAL}`).click();

  await expect(button(page, 'Guardando…')).toHaveCount(0, { timeout: 45_000 });
  // The failure is not a notice that another one could replace: it is written by the button.
  const failure = page.getByRole('main').getByRole('alert');
  await expect(failure).toContainText(/conexión|internet/i);
  await expect(failure).toBeInViewport();
  await restoreSignal(context);
  await button(page, `Entregado · ${TOTAL}`).click();
  await expect(carrying(page, 'Llegaste')).toHaveCount(0);
});

// With the signal back the read comes again by itself (2026-12-29): "Reintentar" is pressed while
// there is still none, and it says so again instead of hanging.
test('the signal is lost before the shift is read: "Reintentar" without it says so again, and it comes back with the signal', async ({
  actors,
}, testInfo) => {
  const { shop } = await streetScene(actors, testInfo);
  // A second phone of the same driver, with nothing kept yet.
  const { page, context } = await actors.open(PHONE);
  await page.setViewportSize({ width: 360, height: 640 });
  const restore = await loseSignalBeforeReading(context, '/driverShifts/');
  await signInAs(page, shop.person('uno'), '/reparto');
  const failed = page.getByRole('heading', { name: NO_SHIFT });
  await expect(failed).toBeVisible({ timeout: 45_000 });
  await button(page, 'Reintentar').click();
  await expect(failed).toBeVisible({ timeout: 45_000 });

  await restore();

  await expect(pendingCards(page)).toHaveCount(1, { timeout: 30_000 });
});

test('the shift that could not be read comes back by itself with the signal', async ({
  actors,
}, testInfo) => {
  // MEDIUM, fixed 2026-12-29: the read lost with the signal is read again on "online".
  const { shop } = await streetScene(actors, testInfo);
  const { page, context } = await actors.open(PHONE);
  const restore = await loseSignalBeforeReading(context, '/driverShifts/');
  await signInAs(page, shop.person('uno'), '/reparto');
  const failed = page.getByRole('heading', { name: NO_SHIFT });
  await expect(failed).toBeVisible({ timeout: 45_000 });

  await restore();

  await expect(failed).toHaveCount(0, { timeout: 20_000 });
});

test('the address lost on accepting: "Reintentar" without signal says so again, and it comes back with the signal', async ({
  actors,
}, testInfo) => {
  const { driver } = await streetScene(actors, testInfo);
  const { page, context } = driver;
  await page.setViewportSize({ width: 360, height: 640 });
  await textSize(context, page, 20);
  const restore = await loseSignalBeforeReading(context, '/orderContacts/');
  await pendingCards(page)
    .first()
    .getByRole('button', { name: /^Aceptar/ })
    .click();
  await expect(carrying(page, 'Por salir')).toBeVisible();
  const retry = page.getByRole('main').getByRole('button', { name: 'Reintentar' });
  await expect(retry).toBeVisible({ timeout: 45_000 });
  await retry.click();
  await expect(retry).toBeVisible({ timeout: 45_000 });

  await restore();

  await expect(page.getByText('Portón verde')).toBeVisible({ timeout: 30_000 });
});

test('the address that could not be read after accepting comes back by itself with the signal', async ({
  actors,
}, testInfo) => {
  // MEDIUM, fixed 2026-12-29: the read lost with the signal is read again on "online".
  const { driver } = await streetScene(actors, testInfo);
  const { page, context } = driver;
  const restore = await loseSignalBeforeReading(context, '/orderContacts/');
  await pendingCards(page)
    .first()
    .getByRole('button', { name: /^Aceptar/ })
    .click();
  await expect(carrying(page, 'Por salir')).toBeVisible();
  const retry = page.getByRole('main').getByRole('button', { name: 'Reintentar' });
  await expect(retry).toBeVisible({ timeout: 45_000 });

  await restore();

  await expect(page.getByText('Portón verde')).toBeVisible({ timeout: 20_000 });
});

test('the amount just charged stays in sight when a new order arrives', async ({
  actors,
}, testInfo) => {
  // LOW, fixed 2026-12-29: with one notice in sight, "Entró un pedido nuevo." took the place of
  // the receipt. Now it waits until the receipt has gone; the new card and the sound do not.
  const { shop, orderId, driver, customer } = await streetScene(actors, testInfo);
  const { page } = driver;
  await toTheDoor(page);
  await backdateArrivalAsAdmin(shop.id, orderId);
  await payCash(page);
  await button(page, `Entregado · ${TOTAL}`).click();
  const receipt = toasts(page).filter({ hasText: 'Cobraste' });
  await expect(receipt).toBeVisible();
  // A finger resting on the notice stops its clock while the next order is sent.
  await receipt.hover();

  await sendOrderTo(customer.page, shop);
  await expect(pendingCards(page)).toHaveCount(1);
  await expect(receipt).toHaveAttribute('data-visible', 'true');
  await expect(toasts(page).filter({ hasText: /pedido nuevo|pedidos nuevos/ })).toHaveCount(0);

  // The finger leaves: the receipt goes its way and then the news is told.
  await page.mouse.move(0, 0);
  await expect(receipt).toHaveCount(0, { timeout: 30_000 });
  await expect(toasts(page).filter({ hasText: /pedido nuevo|pedidos nuevos/ })).toBeVisible();
});
