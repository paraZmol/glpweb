import { expect } from '@playwright/test';
import { runOncePerActorDevices, test } from '../support/actors';
import { type Noticed, noticedBy, spyNotices, touchScreen } from '../support/notice-spy';
import {
  approveShiftOf,
  customerOf,
  h1,
  ownShop,
  pendingCards,
  requestShiftOf,
  sendOrderTo,
  staffOf,
} from '../support/own-shop-orders';
import { lookAway, makeLookable } from '../support/tab-visibility';

test.skip(
  process.env.E2E_EMULATORS !== 'true' || process.env.E2E_ORDERS === 'closed',
  'Needs the seeded emulators with ordering open: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();
test.slow();

// PLAN 7.4: with the app open, whoever waits for something hears it, feels it and reads it once.

const once = (...toasts: string[]): Noticed => ({ vibrations: 1, notes: 2, toasts });
const nothing: Noticed = { vibrations: 0, notes: 0, toasts: [] };
const NEW_ORDER = 'Entró un pedido nuevo.';

test('a new order tells the free driver once; reloading tells nothing, also of an order that came meanwhile', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  await approveShiftOf(shop, 'uno');
  const { actor: first } = await customerOf(actors, shop, testInfo);
  const { actor: second } = await customerOf(actors, shop, testInfo);
  const { actor: third } = await customerOf(actors, shop, testInfo);
  const driver = await staffOf(actors, shop, 'uno', '/reparto');
  const { page } = driver;
  await makeLookable(page);
  await spyNotices(page);
  await page.goto('/reparto');
  await expect(page.getByText('No hay pedidos por tomar.')).toBeVisible();
  await touchScreen(page);

  await sendOrderTo(first.page, shop);
  await expect(page.getByText(NEW_ORDER)).toBeVisible();
  await expect(pendingCards(page)).toHaveCount(1);
  expect(await noticedBy(page)).toEqual(once(NEW_ORDER));

  // The device still keeps the list with one order: the second one comes with the server's answer.
  await lookAway(page, 'hidden');
  await sendOrderTo(second.page, shop);
  await page.reload();
  await expect(pendingCards(page)).toHaveCount(2);
  await touchScreen(page);
  expect(await noticedBy(page)).toEqual(nothing);

  // What arrives with the tab hidden is told once, on return; the two from before, never.
  await lookAway(page, 'hidden');
  await sendOrderTo(third.page, shop);
  await lookAway(page, 'visible');
  await expect(page.getByText(NEW_ORDER)).toBeVisible();
  await expect(pendingCards(page)).toHaveCount(3);
  expect(await noticedBy(page)).toEqual(once(NEW_ORDER));
  expect([driver, first, second, third].flatMap((person) => person.errors)).toEqual([]);
});

test('the central hears the new order and the customer hears that a driver took it, not its own order', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  await approveShiftOf(shop, 'uno');
  const { actor: customer } = await customerOf(actors, shop, testInfo);
  const central = await staffOf(actors, shop, 'central', '/central');
  const driver = await staffOf(actors, shop, 'uno', '/reparto');
  await spyNotices(central.page);
  await spyNotices(customer.page);
  await central.page.goto('/central/pedidos');
  await expect(central.page.getByText(/^Actualizado /)).toBeVisible();
  await touchScreen(central.page);

  await sendOrderTo(customer.page, shop);
  await expect(central.page.getByText(NEW_ORDER)).toBeVisible();
  expect(await noticedBy(central.page)).toEqual(once(NEW_ORDER));
  await touchScreen(customer.page);
  expect(await noticedBy(customer.page)).toEqual(nothing);

  await pendingCards(driver.page)
    .first()
    .getByRole('button', { name: /^Aceptar/ })
    .click();
  await expect(h1(customer.page, 'Un repartidor tiene tu pedido')).toBeVisible();
  await expect.poll(() => noticedBy(customer.page)).toEqual(once());
  expect(await noticedBy(central.page)).toEqual(once(NEW_ORDER));
  expect([central, customer, driver].flatMap((person) => person.errors)).toEqual([]);
});

test('the central hears a departure to approve, and the driver hears the answer', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  const central = await staffOf(actors, shop, 'central', '/central');
  await spyNotices(central.page);
  await central.page.goto('/central/jornadas');
  await expect(central.page.getByText('Nadie espera tu aprobación.')).toBeVisible();
  await touchScreen(central.page);

  await requestShiftOf(shop, 'uno');
  const asked = 'Hay una salida nueva por aprobar.';
  await expect(central.page.getByText(asked)).toBeVisible();
  expect(await noticedBy(central.page)).toEqual(once(asked));

  const driver = await staffOf(actors, shop, 'uno', '/reparto');
  await spyNotices(driver.page);
  await driver.page.goto('/reparto');
  await expect(
    driver.page.getByRole('heading', { name: 'Tu jornada espera aprobación.' }),
  ).toBeVisible();
  await touchScreen(driver.page);
  const card = central.page.locator('article').first();
  await card.getByRole('button', { name: 'Rechazar' }).click();
  await card.getByRole('button', { name: 'Rechazar jornada' }).click();
  await card.getByLabel('Por qué no sale').fill('Sin balones');
  await card.getByRole('button', { name: 'Rechazar jornada' }).click();
  const answer = 'La central no aprobó tu salida. Motivo: Sin balones';
  await expect(driver.page.getByText(answer)).toBeVisible();
  expect(await noticedBy(driver.page)).toEqual(once(answer));
  expect([central, driver].flatMap((person) => person.errors)).toEqual([]);
});
