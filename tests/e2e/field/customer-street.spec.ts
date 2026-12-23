import { expect, type Page } from '@playwright/test';
import { runOncePerActorDevices, test } from '../support/actors';
import { countDocuments, readDocument } from '../support/emulator-admin';
import { customerOf, orderPath, ownShop } from '../support/own-shop-orders';
import type { OwnDistributor } from '../support/own-distributor';
import { answerAsRemovedByDeploy } from '../support/removed-by-deploy';
import {
  FIRESTORE_WRITES,
  loseAnswerOfNextCommit,
  restoreSignal,
  slowThreeG,
  streetScene,
} from './street';

test.skip(
  process.env.E2E_EMULATORS !== 'true' || process.env.E2E_ORDERS === 'closed',
  'Needs the seeded emulators with ordering open: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();
test.slow();

// Field conditions of the customer (field-tester, PLAN 4.2): a phone with two bars indoors.

const send = (page: Page) => page.getByRole('button', { name: 'Hacer pedido', exact: true });
const OFFLINE_TEXT = 'Sin conexión: para hacer el pedido necesitas internet.';
const NO_SIGNAL = 'No hay conexión. Vuelve a intentar cuando regrese.';
const SLOW_TEXT = /Tu pedido está tardando más de lo normal/;
const ordersOf = (shop: OwnDistributor) => `distributors/${shop.id}/orders`;

async function openForm(page: Page, shop: OwnDistributor) {
  await page.goto(`/d/${shop.slug}/pedir?c=p00-refill-1`);
  await expect(page.getByRole('radio', { name: /Casa/ })).toBeChecked();
  await expect(send(page)).toBeEnabled();
}

test('slow 3G and a nervous double tap on "Hacer pedido" make one order', async ({
  actors,
}, testInfo) => {
  // The waits below allow 60 to 90 s on this network: the 90 s of a test cannot hold them.
  test.setTimeout(240_000);
  const shop = await ownShop(testInfo);
  const { actor } = await customerOf(actors, shop, testInfo);
  const { page, context } = actor;
  await openForm(page, shop);
  await slowThreeG(context, page);

  await send(page).click();
  await send(page)
    .click({ force: true, timeout: 2_000 })
    .catch(() => undefined);
  await send(page)
    .dblclick({ force: true, timeout: 2_000 })
    .catch(() => undefined);

  await expect(page).toHaveURL(/\/pedidos\/[^/?]+\?d=/, { timeout: 90_000 });
  await expect(page.getByRole('heading', { level: 1, name: 'Pedido enviado.' })).toBeVisible({
    timeout: 60_000,
  });
  expect(await countDocuments(ordersOf(shop))).toBe(1);
  expect(actor.errors).toEqual([]);
});

test('without signal the form keeps what was chosen, says why it cannot send and sends when the signal is back', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  const { actor } = await customerOf(actors, shop, testInfo);
  const { page, context } = actor;
  await openForm(page, shop);

  await context.setOffline(true);
  await expect(page.getByText(OFFLINE_TEXT)).toBeVisible();
  await expect(send(page)).toBeDisabled();
  await expect(page.getByRole('radio', { name: /Casa/ })).toBeChecked();
  await context.setOffline(false);

  await expect(page.getByText(OFFLINE_TEXT)).toHaveCount(0);
  await expect(send(page)).toBeEnabled();
  await send(page).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Pedido enviado.' })).toBeVisible();
  expect(await countDocuments(ordersOf(shop))).toBe(1);
  expect(actor.errors).toEqual([]);
});

test('the signal drops as "Hacer pedido" is pressed: nothing is sent, the button comes back and a second try makes one order', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  const { actor } = await customerOf(actors, shop, testInfo);
  const { page, context } = actor;
  await openForm(page, shop);
  let isCut = false;
  await context.route(FIRESTORE_WRITES, async (route) => {
    if (!isCut) {
      isCut = true;
      await context.setOffline(true);
    }
    await route.abort('internetdisconnected');
  });

  await send(page).click();

  await expect(page.getByRole('button', { name: 'Enviando tu pedido…' })).toHaveCount(0, {
    timeout: 45_000,
  });
  expect(await countDocuments(ordersOf(shop))).toBe(0);
  await restoreSignal(context);
  await expect(send(page)).toBeEnabled();
  await send(page).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Pedido enviado.' })).toBeVisible();
  expect(await countDocuments(ordersOf(shop))).toBe(1);
  expect(actor.errors).toEqual([]);
});

// Found 2026-12-06 (MEDIO), fixed 2026-12-13: a lost connection on the first read of the order
// used to read as "the distributor does not take orders"; only a refusal of the rules means that.
test('the signal drops as "Hacer pedido" is pressed: the screen speaks of the connection, not of a closed shop', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  const { actor } = await customerOf(actors, shop, testInfo);
  const { page, context } = actor;
  await openForm(page, shop);
  let isCut = false;
  await context.route(FIRESTORE_WRITES, async (route) => {
    if (!isCut) {
      isCut = true;
      await context.setOffline(true);
    }
    await route.abort('internetdisconnected');
  });

  await send(page).click();

  await expect(page.getByText(NO_SIGNAL)).toBeVisible({ timeout: 45_000 });
  await expect(page.getByText(/no está recibiendo pedidos/)).toHaveCount(0);
});

test('the order reaches the server but the answer is lost: trying again never makes a second order', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  const { actor } = await customerOf(actors, shop, testInfo);
  const { page, context } = actor;
  await openForm(page, shop);
  await loseAnswerOfNextCommit(context);

  await send(page).click();
  await expect(page.getByRole('button', { name: 'Enviando tu pedido…' })).toHaveCount(0, {
    timeout: 45_000,
  });
  await restoreSignal(context);
  await expect.poll(() => countDocuments(ordersOf(shop))).toBe(1);
  await expect(send(page)).toBeEnabled();
  await send(page).click();

  // The second press is refused as "you already have an order", with the way to it.
  await expect(page.getByRole('link', { name: 'Ver mi pedido' })).toBeVisible();
  expect(await countDocuments(ordersOf(shop))).toBe(1);
  expect(actor.errors).toEqual([]);
});

// CI 2026-12-17: an order whose answer did not come left the form spinning in silence. A send
// with no answer for a while says so; when the answer arrives, the confirmation follows.
test('the server takes long to answer the order: the form says so, sends nothing else and confirms once it answers', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  const { actor } = await customerOf(actors, shop, testInfo);
  const { page, context } = actor;
  await openForm(page, shop);
  let answer: () => void = () => undefined;
  const answered = new Promise<void>((resolve) => (answer = resolve));
  await context.route(/documents:commit/, async (route) => {
    await answered;
    await route.continue();
  });

  await send(page).click();

  await expect(page.getByText(SLOW_TEXT)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Enviando tu pedido…' })).toBeDisabled();
  expect(await countDocuments(ordersOf(shop))).toBe(0);
  answer();
  await expect(page.getByRole('heading', { level: 1, name: 'Pedido enviado.' })).toBeVisible();
  expect(await countDocuments(ordersOf(shop))).toBe(1);
  expect(actor.errors).toEqual([]);
});

test('a new version published while the order is in course: the screen asks to update, never reloads by itself and the order is still there', async ({
  actors,
}, testInfo) => {
  const { shop, orderId, customer } = await streetScene(actors, testInfo);
  const { page } = customer;
  await page.goto(`/pedidos/${orderId}?d=${shop.slug}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Pedido enviado.' })).toBeVisible();
  // The next part of the app the customer opens no longer downloads: a deploy replaced it.
  let isBroken = true;
  await page.route(/\/assets\/.*\.js$/, (route) =>
    isBroken ? answerAsRemovedByDeploy(route) : route.continue(),
  );

  await page.getByRole('link', { name: 'Contacto y reclamos' }).click();

  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Hay una versión nueva de Hornilla.',
  );
  // Signed in, home is their own, not the front page (ux-reviewer, 2026-12-23).
  await expect(page.getByRole('link', { name: 'Ir a mi inicio' })).toHaveAttribute('href', '/app');
  // It waits for the person: no reload by itself in the middle of an order.
  await page.waitForTimeout(2_000);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Hay una versión nueva de Hornilla.',
  );
  isBroken = false;
  await page.getByRole('button', { name: 'Actualizar' }).click();
  await expect(page).toHaveURL(/\/contacto$/);
  // Nothing of the order was lost: it is one tap away, as it was.
  await page.goto(`/pedidos/${orderId}?d=${shop.slug}`);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Esperando repartidor.' }),
  ).toBeVisible();
  expect(await readDocument(orderPath(shop, orderId))).toMatchObject({ status: 'pending' });
  expect(customer.errors).toEqual([]);
});
