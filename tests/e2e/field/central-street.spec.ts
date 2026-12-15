import { expect, type Page } from '@playwright/test';
import { runOncePerActorDevices, test } from '../support/actors';
import { placePin } from '../support/central-pin';
import { countDocuments } from '../support/emulator-admin';
import { stubMapServices } from '../support/order-fixtures';
import {
  boardRow,
  customerOf,
  h1,
  ownShop,
  sendOrderTo,
  staffOf,
} from '../support/own-shop-orders';
import { lookAway, makeLookable } from '../support/tab-visibility';
import { FIRESTORE_WRITES, loseAnswerOfNextCommit, restoreSignal, SEEN_OFFLINE } from './street';

test.skip(
  process.env.E2E_EMULATORS !== 'true' || process.env.E2E_ORDERS === 'closed',
  'Needs the seeded emulators with ordering open: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();
test.slow();

// Field conditions of the office (field-tester, PLAN 4.4): a desk on a bad line.

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const NO_SIGNAL = 'No hay conexión. Vuelve a intentar cuando regrese.';
const PHONE_CALLER = 'Llamada de Calle';

async function fillPhoneOrder(page: Page, plant: { latitude: number; longitude: number }) {
  await page.getByRole('button', { name: 'Pedido por teléfono', exact: true }).click();
  await page.getByLabel('Nombre de quien llama').fill(PHONE_CALLER);
  await page.getByLabel('Celular').fill('900 000 071');
  await page.getByLabel('Dirección', { exact: true }).fill('Jr. Calle 45');
  await button(page, 'Agregar Balón 10 kg Marca Flujo, recarga').click();
  await placePin(page, `${plant.latitude}, ${plant.longitude}`);
  await button(page, 'Registrar pedido').click();
  await page.getByLabel('Ya le avisé a la persona que sus datos se anotan.').check();
}

test('the board flickers offline and online: it says it shows the last copy, and no order or notice is doubled', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  const { actor: customer, account } = await customerOf(actors, shop, testInfo);
  const central = await staffOf(actors, shop, 'central', '/central');
  const { page, context } = central;
  await page.goto('/central/pedidos');
  await expect(page.getByText(/^Actualizado /)).toBeVisible();
  await sendOrderTo(customer.page, shop);
  await expect(boardRow(page, account.displayName)).toBeVisible();

  for (let cycle = 0; cycle < 3; cycle += 1) {
    await context.setOffline(true);
    await expect(page.getByText(SEEN_OFFLINE)).toBeVisible();
    // What was on screen stays, once.
    await expect(boardRow(page, account.displayName)).toBeVisible();
    await expect(button(page, 'Pedido por teléfono')).toBeDisabled();
    await context.setOffline(false);
    await expect(page.getByText(SEEN_OFFLINE)).toHaveCount(0);
  }
  await expect(page.getByRole('button', { name: new RegExp(account.displayName) })).toHaveCount(1);
  // No stacked toasts after all the flickering.
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0);
  expect(central.errors).toEqual([]);
});

test('the central looks at another window during the call: the phone form stays in place with the focus where it was', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  const { page } = await staffOf(actors, shop, 'central', '/central');
  await makeLookable(page);
  await page.goto('/central/pedidos');
  await page.getByRole('button', { name: 'Pedido por teléfono', exact: true }).click();
  await page.getByLabel('Nombre de quien llama').fill(PHONE_CALLER);
  const address = page.getByLabel('Dirección', { exact: true });
  await address.click();
  await page.keyboard.type('Jr. Calle');
  // The same field, not a new one with the same text: the form is never taken down.
  await address.evaluate((node) => node.setAttribute('data-e2e-kept', 'true'));

  for (let turn = 0; turn < 2; turn += 1) {
    await lookAway(page, 'hidden');
    await lookAway(page, 'visible');
  }
  await page.keyboard.type(' 45');

  await expect(address).toHaveValue('Jr. Calle 45');
  await expect(address).toHaveAttribute('data-e2e-kept', 'true');
  await expect(address).toBeFocused();
});

test('a phone order cut before it leaves registers nothing; with the signal back it is registered once', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  const central = await staffOf(actors, shop, 'central', '/central');
  const { page, context } = central;
  await stubMapServices(page);
  await page.goto('/central/pedidos');
  await expect(page.getByText(/^Actualizado /)).toBeVisible();
  await fillPhoneOrder(page, shop.plant);
  const ordersPath = `distributors/${shop.id}/orders`;
  const before = await countDocuments(ordersPath);
  let isCut = false;
  await context.route(FIRESTORE_WRITES, async (route) => {
    if (!isCut) {
      isCut = true;
      await context.setOffline(true);
    }
    await route.abort('internetdisconnected');
  });

  await button(page, 'Registrar pedido').click();

  await expect(page.getByText(NO_SIGNAL)).toBeVisible({ timeout: 45_000 });
  await expect(page.getByText(/^Registraste el pedido #/)).toHaveCount(0);
  expect(await countDocuments(ordersPath)).toBe(before);
  await restoreSignal(context);
  await expect(button(page, 'Registrar pedido')).toBeEnabled();
  // What was typed is still there: the person does not start again.
  await expect(page.getByLabel('Nombre de quien llama')).toHaveValue(PHONE_CALLER);
  await button(page, 'Registrar pedido').click();
  await expect(page.getByText(/^Registraste el pedido #/)).toBeVisible();
  expect(await countDocuments(ordersPath)).toBe(before + 1);
  expect(central.errors).toEqual([]);
});

// Found 2026-12-06 (MEDIO), fixed 2026-12-13: the form reserves the order id once and a retry
// sends the same one, so a call whose answer was lost is never registered twice.
test('the phone order reaches the server but the answer is lost: pressing again never registers a second order', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  const central = await staffOf(actors, shop, 'central', '/central');
  const { page, context } = central;
  await stubMapServices(page);
  await page.goto('/central/pedidos');
  await expect(page.getByText(/^Actualizado /)).toBeVisible();
  await expect(h1(page, 'Pedidos.')).toBeVisible();
  await fillPhoneOrder(page, shop.plant);
  const ordersPath = `distributors/${shop.id}/orders`;
  const before = await countDocuments(ordersPath);
  await loseAnswerOfNextCommit(context);

  await button(page, 'Registrar pedido').click();
  await expect(page.getByText(NO_SIGNAL)).toBeVisible({ timeout: 45_000 });
  await restoreSignal(context);
  await expect.poll(() => countDocuments(ordersPath)).toBe(before + 1);

  // The person, told "no connection", presses again: that must not make a second order.
  const again = button(page, 'Registrar pedido');
  await expect(again).toBeEnabled();
  await again.click();
  await page.waitForTimeout(3_000);
  expect(await countDocuments(ordersPath)).toBe(before + 1);
  expect(central.errors).toEqual([]);
});
