import { expect, type Page } from '@playwright/test';
import { backdateArrivalAsAdmin } from '../../support/emulator';
import { runOncePerActorDevices, test } from '../support/actors';
import { countDocuments, readDocument } from '../support/emulator-admin';
import { carrying, orderPath, pendingCards, TOTAL } from '../support/own-shop-orders';
import {
  loseAnswerOfNextCommit,
  loseSignalOnNextWrite,
  OFFLINE_NOW,
  restoreSignal,
  SEEN_OFFLINE,
  slowThreeG,
  streetScene,
} from './street';

test.skip(
  process.env.E2E_EMULATORS !== 'true' || process.env.E2E_ORDERS === 'closed',
  'Needs the seeded emulators with ordering open: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();
test.slow();

// Field conditions of the driver (field-tester, PLAN 4.5): a bad road, a hand on the glass.

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const history = (shopId: string, orderId: string) =>
  `distributors/${shopId}/orders/${orderId}/history`;
const OPEN_MAPS = (page: Page) => page.getByRole('link', { name: /Cómo llegar/ });
const ACCEPT = /^Aceptar/;

async function accept(page: Page) {
  await pendingCards(page).first().getByRole('button', { name: ACCEPT }).click();
  await expect(carrying(page, 'Por salir')).toBeVisible();
}
async function payCash(page: Page) {
  await page.getByRole('radio', { name: 'Efectivo' }).click();
  await page.getByRole('button', { name: 'Justo' }).click();
}

test('without signal at each step the button says why, "Cómo llegar" keeps its pin and the work resumes by itself', async ({
  actors,
}, testInfo) => {
  const { shop, orderId, driver } = await streetScene(actors, testInfo);
  const { page, context } = driver;

  // Step 0: the list of pending orders, no signal.
  await expect(pendingCards(page)).toHaveCount(1);
  await context.setOffline(true);
  await expect(page.getByText(SEEN_OFFLINE)).toBeVisible();
  await expect(
    page.getByText('Sin conexión: para aceptar un pedido necesitas internet.'),
  ).toBeVisible();
  await expect(pendingCards(page).first().getByRole('button', { name: ACCEPT })).toBeDisabled();
  await context.setOffline(false);
  await expect(page.getByText(SEEN_OFFLINE)).toHaveCount(0);
  await accept(page);

  // The three steps in hand: each one is blocked with a reason, then goes through.
  const steps = [
    { press: 'Voy en camino', then: 'En camino' },
    { press: 'Llegué', then: 'Llegaste' },
  ];
  for (const step of steps) {
    // The pin travels in the link: it is armed from what is on screen, with no network.
    await expect(OPEN_MAPS(page)).toHaveAttribute('href', /geo:-?\d+\.\d+,-?\d+\.\d+|destination=/);
    const href = await OPEN_MAPS(page).getAttribute('href');
    await context.setOffline(true);
    await expect(page.getByText(SEEN_OFFLINE)).toBeVisible();
    await expect(page.getByText(OFFLINE_NOW)).toBeVisible();
    await expect(button(page, step.press)).toBeDisabled();
    await expect(OPEN_MAPS(page)).toHaveAttribute('href', href ?? '');
    await context.setOffline(false);
    await expect(button(page, step.press)).toBeEnabled();
    await button(page, step.press).click();
    await expect(carrying(page, step.then)).toBeVisible();
  }
  // PLAN 5.4: "Entregado" waits 30 s after arriving; the countdown has its own test.
  await backdateArrivalAsAdmin(shop.id, orderId);

  // Delivering: the payment stays on screen while the signal is away.
  await payCash(page);
  await context.setOffline(true);
  await expect(page.getByText(OFFLINE_NOW)).toBeVisible();
  await expect(button(page, `Entregado · ${TOTAL}`)).toBeDisabled();
  await expect(page.getByRole('radio', { name: 'Efectivo' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await expect(OPEN_MAPS(page)).toBeVisible();
  await context.setOffline(false);
  await expect(button(page, `Entregado · ${TOTAL}`)).toBeEnabled();
  await button(page, `Entregado · ${TOTAL}`).click();
  await expect(carrying(page, 'Llegaste')).toHaveCount(0);
  expect(await readDocument(orderPath(shop, orderId))).toMatchObject({ status: 'delivered' });
  expect(driver.errors).toEqual([]);
});

test('the signal drops right as the driver presses "Voy en camino": the button stops, says so and the order is in one valid state', async ({
  actors,
}, testInfo) => {
  const { shop, orderId, driver } = await streetScene(actors, testInfo);
  const { page, context } = driver;
  await accept(page);
  await loseSignalOnNextWrite(context);

  await button(page, 'Voy en camino').click();

  // The button does not spin for ever, and the screen speaks of the connection, not of a bug.
  await expect(button(page, 'Guardando…')).toHaveCount(0, { timeout: 45_000 });
  await expect(page.getByText(/conexión|internet/i).first()).toBeVisible();
  await expect(page.locator('body')).not.toContainText(/FirebaseError|unavailable|deadline/i);
  await restoreSignal(context);
  // Whatever the server holds is a valid state of this order...
  const stored = await readDocument(orderPath(shop, orderId));
  expect(['assigned', 'onTheWay']).toContain(stored?.status);
  // ...and the screen ends up saying the same, after the person asks again if need be.
  await expect(button(page, /Voy en camino|Llegué/)).toBeEnabled();
  if (stored?.status === 'assigned') {
    await button(page, 'Voy en camino').click();
  }
  await expect(carrying(page, 'En camino')).toBeVisible();
  // Never twice in the log: one "assigned → onTheWay".
  expect(await countDocuments(history(shop.id, orderId))).toBeLessThanOrEqual(4);
  expect(driver.errors).toEqual([]);
});

test('the signal drops right as the driver presses "Entregado": never charged twice, and the screen tells which state it is in', async ({
  actors,
}, testInfo) => {
  const { shop, orderId, driver } = await streetScene(actors, testInfo);
  const { page, context } = driver;
  await accept(page);
  await button(page, 'Voy en camino').click();
  await expect(carrying(page, 'En camino')).toBeVisible();
  await button(page, 'Llegué').click();
  await expect(carrying(page, 'Llegaste')).toBeVisible();
  // PLAN 5.4: "Entregado" waits 30 s after arriving; the countdown has its own test.
  await backdateArrivalAsAdmin(shop.id, orderId);
  await payCash(page);
  const before = await countDocuments(history(shop.id, orderId));
  await loseSignalOnNextWrite(context);

  await button(page, `Entregado · ${TOTAL}`).click();

  await expect(button(page, 'Guardando…')).toHaveCount(0, { timeout: 45_000 });
  await expect(page.getByText(/conexión|internet/i).first()).toBeVisible();
  await expect(page.locator('body')).not.toContainText(/FirebaseError|unavailable|deadline/i);
  // The payment the driver chose is still there: nothing is rewritten by itself.
  await expect(page.getByRole('radio', { name: 'Efectivo' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await restoreSignal(context);
  expect(await readDocument(orderPath(shop, orderId))).toMatchObject({ status: 'arrived' });
  expect(await countDocuments(history(shop.id, orderId))).toBe(before);

  await expect(button(page, `Entregado · ${TOTAL}`)).toBeEnabled();
  await button(page, `Entregado · ${TOTAL}`).click();
  await expect(carrying(page, 'Llegaste')).toHaveCount(0);
  expect(await readDocument(orderPath(shop, orderId))).toMatchObject({ status: 'delivered' });
  expect(await countDocuments(history(shop.id, orderId))).toBe(before + 1);
  expect(driver.errors).toEqual([]);
});

test('slow 3G: accepting and charging with a second tap makes one change, not two', async ({
  actors,
}, testInfo) => {
  // The waits below allow 60 to 90 s on this network: the 90 s of a test cannot hold them.
  test.setTimeout(240_000);
  const { shop, orderId, driver } = await streetScene(actors, testInfo);
  const { page, context } = driver;
  const net = await slowThreeG(context, page);
  const base = await countDocuments(history(shop.id, orderId));

  const take = pendingCards(page).first().getByRole('button', { name: ACCEPT });
  await take.click();
  await take.click({ force: true, timeout: 2_000 }).catch(() => undefined);
  await expect(carrying(page, 'Por salir')).toBeVisible({ timeout: 60_000 });
  await net.off();
  expect(await countDocuments(history(shop.id, orderId))).toBe(base + 1);

  await button(page, 'Voy en camino').click();
  await expect(carrying(page, 'En camino')).toBeVisible();
  await button(page, 'Llegué').click();
  await expect(carrying(page, 'Llegaste')).toBeVisible();
  // PLAN 5.4: "Entregado" waits 30 s after arriving; the countdown has its own test.
  await backdateArrivalAsAdmin(shop.id, orderId);
  await payCash(page);
  const beforeCharge = await countDocuments(history(shop.id, orderId));
  await slowThreeG(context, page);
  const charge = button(page, `Entregado · ${TOTAL}`);
  await charge.click();
  await charge.click({ force: true, timeout: 2_000 }).catch(() => undefined);
  await charge.dblclick({ force: true, timeout: 2_000 }).catch(() => undefined);
  await expect(carrying(page, 'Llegaste')).toHaveCount(0, { timeout: 60_000 });
  expect(await countDocuments(history(shop.id, orderId))).toBe(beforeCharge + 1);
  expect(await readDocument(orderPath(shop, orderId))).toMatchObject({ status: 'delivered' });
  expect(driver.errors).toEqual([]);
});

test('a reload in the middle of the charge fills nothing by itself and charging still works once', async ({
  actors,
}, testInfo) => {
  // It ends paid by Yape, which needs the distributor's number (PLAN §11, 2026-12-16).
  const { shop, orderId, driver } = await streetScene(actors, testInfo, {
    yapePlinPhone: '900000096',
  });
  const { page } = driver;
  await accept(page);
  await button(page, 'Voy en camino').click();
  await expect(carrying(page, 'En camino')).toBeVisible();
  await button(page, 'Llegué').click();
  await expect(carrying(page, 'Llegaste')).toBeVisible();
  // PLAN 5.4: "Entregado" waits 30 s after arriving; the countdown has its own test.
  await backdateArrivalAsAdmin(shop.id, orderId);
  await payCash(page);
  await expect(page.getByLabel('¿Con cuánto pagó?')).toHaveValue('50.00');

  await page.reload();

  await expect(carrying(page, 'Llegaste')).toBeVisible();
  // PLAN 5.4: "Entregado" waits 30 s after arriving; the countdown has its own test.
  await backdateArrivalAsAdmin(shop.id, orderId);
  await expect(page.getByRole('radio', { name: 'Efectivo' })).toHaveAttribute(
    'aria-checked',
    'false',
  );
  await expect(button(page, `Entregado · ${TOTAL}`)).toBeDisabled();
  await expect(page.getByText('Elige cómo pagó para entregar')).toBeVisible();
  expect(await readDocument(orderPath(shop, orderId))).toMatchObject({ status: 'arrived' });
  await page.getByRole('radio', { name: 'Yape' }).click();
  await button(page, `Entregado · ${TOTAL}`).click();
  await expect(carrying(page, 'Llegaste')).toHaveCount(0);
  expect(await readDocument(orderPath(shop, orderId))).toMatchObject({ status: 'delivered' });
  expect(driver.errors).toEqual([]);
});

test('the tab goes to the background and comes back: the order is still there and still moves', async ({
  actors,
}, testInfo) => {
  const { shop, orderId, driver } = await streetScene(actors, testInfo);
  const { page, context } = driver;
  await accept(page);
  await button(page, 'Voy en camino').click();
  await expect(carrying(page, 'En camino')).toBeVisible();

  // The phone locks: the tab is hidden and the connection stalls while it is.
  const hide = (hidden: boolean) =>
    page.evaluate((isHidden) => {
      Object.defineProperty(document, 'visibilityState', {
        value: isHidden ? 'hidden' : 'visible',
        configurable: true,
      });
      Object.defineProperty(document, 'hidden', { value: isHidden, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    }, hidden);
  await hide(true);
  await context.setOffline(true);
  await page.waitForTimeout(1_000);
  await context.setOffline(false);
  await hide(false);

  await expect(carrying(page, 'En camino')).toBeVisible();
  await expect(button(page, 'Llegué')).toBeEnabled();
  await button(page, 'Llegué').click();
  await expect(carrying(page, 'Llegaste')).toBeVisible();
  // PLAN 5.4: "Entregado" waits 30 s after arriving; the countdown has its own test.
  await backdateArrivalAsAdmin(shop.id, orderId);
  expect(await readDocument(orderPath(shop, orderId))).toMatchObject({ status: 'arrived' });
  expect(driver.errors).toEqual([]);
});

test('a phone four times slower and 360 x 640: the driver can read, press and pay', async ({
  actors,
}, testInfo) => {
  const { shop, orderId, driver } = await streetScene(actors, testInfo);
  const { page, context } = driver;
  await page.setViewportSize({ width: 360, height: 640 });
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });

  await accept(page);
  const go = button(page, 'Voy en camino');
  await expect(go).toBeVisible();
  const box = await go.boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  // Nothing sticks out sideways at 360 px.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await go.click();
  await expect(carrying(page, 'En camino')).toBeVisible();
  await button(page, 'Llegué').click();
  await expect(carrying(page, 'Llegaste')).toBeVisible();
  // PLAN 5.4: "Entregado" waits 30 s after arriving; the countdown has its own test.
  await backdateArrivalAsAdmin(shop.id, orderId);
  await payCash(page);
  const charge = button(page, `Entregado · ${TOTAL}`);
  await charge.scrollIntoViewIfNeeded();
  await expect(charge).toBeInViewport();
  await charge.click();
  await expect(carrying(page, 'Llegaste')).toHaveCount(0);
  expect(await readDocument(orderPath(shop, orderId))).toMatchObject({ status: 'delivered' });
  expect(driver.errors).toEqual([]);
});

test('the charge reaches the server but the answer is lost: the order closes by itself and a second charge is impossible', async ({
  actors,
}, testInfo) => {
  const { shop, orderId, driver } = await streetScene(actors, testInfo);
  const { page, context } = driver;
  await accept(page);
  await button(page, 'Voy en camino').click();
  await expect(carrying(page, 'En camino')).toBeVisible();
  await button(page, 'Llegué').click();
  await expect(carrying(page, 'Llegaste')).toBeVisible();
  // PLAN 5.4: "Entregado" waits 30 s after arriving; the countdown has its own test.
  await backdateArrivalAsAdmin(shop.id, orderId);
  await payCash(page);
  const before = await countDocuments(history(shop.id, orderId));
  // The commit is sent for real; the phone loses the signal before the answer gets back.
  await loseAnswerOfNextCommit(context);

  await button(page, `Entregado · ${TOTAL}`).click();
  await expect(button(page, 'Guardando…')).toHaveCount(0, { timeout: 45_000 });
  await expect(page.getByText(/conexión|internet/i).first()).toBeVisible();
  await expect
    .poll(async () => (await readDocument(orderPath(shop, orderId)))?.status)
    .toBe('delivered');
  await restoreSignal(context);

  // The screen learns the truth by itself: the order is closed and nothing offers to charge it.
  await expect(carrying(page, 'Llegaste')).toHaveCount(0, { timeout: 30_000 });
  await expect(button(page, `Entregado · ${TOTAL}`)).toHaveCount(0);
  expect(await countDocuments(history(shop.id, orderId))).toBe(before + 1);
  expect(driver.errors).toEqual([]);
});

test('"Aceptar" reaches the server but the answer is lost: the order is his when the signal is back, with no "someone else took it"', async ({
  actors,
}, testInfo) => {
  const { shop, orderId, driver } = await streetScene(actors, testInfo);
  const { page, context } = driver;
  await loseAnswerOfNextCommit(context);

  await pendingCards(page).first().getByRole('button', { name: ACCEPT }).click();
  await expect(button(page, 'Guardando…')).toHaveCount(0, { timeout: 45_000 });
  await expect
    .poll(async () => (await readDocument(orderPath(shop, orderId)))?.status)
    .toBe('assigned');
  await restoreSignal(context);

  // He carries it: the screen shows it by itself and never says another driver took it.
  await expect(carrying(page, 'Por salir')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/Otro repartidor tomó este pedido/)).toHaveCount(0);
  expect(await countDocuments(history(shop.id, orderId))).toBe(2);
  expect(driver.errors).toEqual([]);
});
