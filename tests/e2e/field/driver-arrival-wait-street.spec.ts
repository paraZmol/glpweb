import { expect, type Page } from '@playwright/test';
import { runOncePerActorDevices, test } from '../support/actors';
import { countDocuments, readDocument } from '../support/emulator-admin';
import { orderPath, TOTAL } from '../support/own-shop-orders';
import { freezeScreen, lookAway } from '../support/tab-visibility';
import { OFFLINE_NOW } from './street';
import { arriveWithOrder, arrivedSecondsAgo, secondsSaid, shiftScene } from './shift-street';

test.skip(
  process.env.E2E_EMULATORS !== 'true' || process.env.E2E_ORDERS === 'closed',
  'Needs the seeded emulators with ordering open: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();
test.slow();

// Field conditions of the 30 s between "Ya llegué" and "Entregado" (field-tester, PLAN 5.4):
// the clock is the stored arrival, so a lost signal, a reload, a sleeping tab and a slow phone
// must neither open the button early nor leave it stuck. EVERYTHING HERE IS INVENTED.

const WAIT_SECONDS = 30;
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const WAITING = /^Entregado en \d+ s$/;
const history = (shopId: string, orderId: string) =>
  `distributors/${shopId}/orders/${orderId}/history`;

async function payCash(page: Page) {
  await page.getByRole('radio', { name: 'Efectivo' }).click();
  await page.getByRole('button', { name: 'Justo' }).click();
}

test('the signal drops and returns during the 30 s: the button does not open early nor stay stuck', async ({
  actors,
}, testInfo) => {
  const scene = await shiftSceneArrived(actors, testInfo);
  const { page, context } = scene.driver;
  const arrivedMs = Date.now() - 20_000;
  await arrivedSecondsAgo(scene, 20);
  await payCash(page);
  await expect(button(page, WAITING)).toBeDisabled();

  await context.setOffline(true);
  await expect(page.getByText(OFFLINE_NOW)).toBeVisible();
  await page.waitForTimeout(3_000);
  await context.setOffline(false);

  // Back with signal the clock did not stop and did not restart from 30.
  const said = await secondsSaid(page, WAITING);
  if (said !== null) {
    expect(said).toBeLessThanOrEqual(
      WAIT_SECONDS - Math.floor((Date.now() - arrivedMs) / 1000) + 1,
    );
  }
  const charge = button(page, `Entregado · ${TOTAL}`);
  await expect(charge).toBeEnabled({ timeout: 20_000 });
  expect(Date.now()).toBeGreaterThanOrEqual(arrivedMs + WAIT_SECONDS * 1000 - 1_000);
  await charge.click();
  await expect(page.getByText(`Entregado. Cobraste ${TOTAL}.`)).toBeVisible();
  expect(await readDocument(orderPath(scene.shop, scene.orderId))).toMatchObject({
    status: 'delivered',
  });
  expect(scene.driver.errors).toEqual([]);
});

test('the wait is over while the signal is away: "Entregado" stays closed with the reason, and delivers once when it is back', async ({
  actors,
}, testInfo) => {
  const scene = await shiftSceneArrived(actors, testInfo);
  const { page, context } = scene.driver;
  await arrivedSecondsAgo(scene, 60);
  await payCash(page);
  const charge = button(page, `Entregado · ${TOTAL}`);
  await expect(charge).toBeEnabled();
  const before = await countDocuments(history(scene.shop.id, scene.orderId));

  await context.setOffline(true);
  await expect(page.getByText(OFFLINE_NOW)).toBeVisible();
  await expect(charge).toBeDisabled();
  await charge.click({ force: true, timeout: 2_000 }).catch(() => undefined);
  await page.waitForTimeout(1_000);
  expect(await readDocument(orderPath(scene.shop, scene.orderId))).toMatchObject({
    status: 'arrived',
  });
  await context.setOffline(false);

  await expect(charge).toBeEnabled();
  await charge.click();
  await charge.click({ force: true, timeout: 1_000 }).catch(() => undefined);
  await expect(page.getByText(`Entregado. Cobraste ${TOTAL}.`)).toBeVisible();
  expect(await countDocuments(history(scene.shop.id, scene.orderId))).toBe(before + 1);
  expect(scene.driver.errors).toEqual([]);
});

test('a reload in the middle of the 30 s picks the countdown up where it was, not from 30', async ({
  actors,
}, testInfo) => {
  const scene = await shiftSceneArrived(actors, testInfo);
  const { page } = scene.driver;
  await expect(button(page, WAITING)).toBeDisabled();
  await page.waitForTimeout(8_000);

  await page.reload();

  await expect(page.getByText(/^Pedido · Llegaste$/)).toBeVisible();
  const said = await secondsSaid(page, WAITING);
  expect(said).not.toBeNull();
  // Eight seconds went by before the reload (and a few more while it loaded).
  expect(said as number).toBeLessThanOrEqual(WAIT_SECONDS - 8);
  await payCash(page);
  await expect(button(page, `Entregado · ${TOTAL}`)).toBeEnabled({ timeout: 30_000 });
  await button(page, `Entregado · ${TOTAL}`).click();
  await expect(page.getByText(`Entregado. Cobraste ${TOTAL}.`)).toBeVisible();
  expect(scene.driver.errors).toEqual([]);
});

test('the tab sleeps during the 30 s: on return the countdown has caught up and "Entregado" is open', async ({
  actors,
}, testInfo) => {
  const scene = await shiftSceneArrived(actors, testInfo);
  const { page } = scene.driver;
  await arrivedSecondsAgo(scene, 20);
  await payCash(page);
  await expect(button(page, WAITING)).toBeDisabled();
  await freezeScreen(page);
  await payCash(page);

  await lookAway(page, 'hidden');
  await page.waitForTimeout(11_000);
  await lookAway(page, 'visible');

  await expect(button(page, `Entregado · ${TOTAL}`)).toBeEnabled({ timeout: 3_000 });
  await button(page, `Entregado · ${TOTAL}`).click();
  await expect(page.getByText(`Entregado. Cobraste ${TOTAL}.`)).toBeVisible();
  expect(scene.driver.errors).toEqual([]);
});

test('a phone four times slower and 360 x 640: the countdown only goes down, never opens early, and delivers', async ({
  actors,
}, testInfo) => {
  const scene = await shiftSceneArrived(actors, testInfo);
  const { page, context } = scene.driver;
  await page.setViewportSize({ width: 360, height: 640 });
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const arrivedMs = Date.now() - 20_000;
  await arrivedSecondsAgo(scene, 20);
  await payCash(page);

  const seen: number[] = [];
  while (Date.now() < arrivedMs + (WAIT_SECONDS + 2) * 1000) {
    const said = await secondsSaid(page, WAITING);
    if (said !== null) seen.push(said);
    else break;
    await page.waitForTimeout(700);
  }
  expect(seen.length).toBeGreaterThan(2);
  for (let i = 1; i < seen.length; i += 1) expect(seen[i]!).toBeLessThanOrEqual(seen[i - 1]!);
  const charge = button(page, `Entregado · ${TOTAL}`);
  await expect(charge).toBeEnabled({ timeout: 10_000 });
  expect(Date.now()).toBeGreaterThanOrEqual(arrivedMs + WAIT_SECONDS * 1000 - 1_000);
  await charge.scrollIntoViewIfNeeded();
  await expect(charge).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await charge.click();
  await expect(page.getByText(`Entregado. Cobraste ${TOTAL}.`)).toBeVisible();
  expect(scene.driver.errors).toEqual([]);
});

/** The scene with the order taken, started and arrived (arrival is "just now"). */
async function shiftSceneArrived(
  actors: Parameters<typeof shiftScene>[0],
  testInfo: Parameters<typeof shiftScene>[1],
) {
  const scene = await shiftScene(actors, testInfo);
  await arriveWithOrder(scene);
  return scene;
}
