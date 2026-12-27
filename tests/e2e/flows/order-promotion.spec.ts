import { expect, type Page } from '@playwright/test';
import { runOncePerActorDevices, test } from '../support/actors';
import { placePin } from '../support/central-pin';
import {
  findDocumentId,
  patchDocument,
  readDocument,
  writeDocument,
} from '../support/emulator-admin';
import { stubMapServices } from '../support/order-fixtures';
import {
  approveShiftOf,
  boardRow,
  carrying,
  customerOf,
  h1,
  orderPath,
  ownShop,
  pendingCards,
  sendOrderTo,
  staffOf,
  untilNoPendingOrders,
} from '../support/own-shop-orders';

test.skip(
  process.env.E2E_EMULATORS !== 'true' || process.env.E2E_ORDERS === 'closed',
  'Needs the seeded emulators with ordering open: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();
// Three people, each loading the app cold.
test.slow();

// PLAN 4.2 (user 2026-12-13): a promotion of the distributor applies to the order by itself, its
// price and its name are frozen in the order, and the driver and the central read the same total
// the customer accepted; cancelling gives its units back. The own shop sells its 10 kg refill at
// S/ 50.00; "Semana del gas" (S/ 10 menos) leaves it at S/ 40.00, at most 2 per order.

const DAY_MS = 24 * 60 * 60 * 1000;
const FROZEN = 'S/ 80.00';
const TITLE = 'Semana del gas';
const NAMED = `${TITLE} · Ahorras S/ 20.00`;

/** "S/ 10 menos" on the refill of p00, live since a minute ago, with the price lock of p00. */
async function publishPromotion(shopId: string, founderUid: string) {
  const now = new Date();
  const endsAt = new Date(now.getTime() + 7 * DAY_MS);
  await writeDocument(`distributors/${shopId}/promotions/o00`, {
    title: TITLE,
    type: 'amountOff',
    amountCents: 1000,
    productIds: ['p00'],
    saleMode: 'refill',
    startsAt: new Date(now.getTime() - 60_000),
    endsAt,
    active: true,
    maxUnitsPerOrder: 2,
    totalUnits: null,
    soldUnits: 0,
    conditions: '',
    createdBy: founderUid,
    createdAt: now,
    updatedAt: now,
    switchedOffBy: null,
    switchedOffAt: null,
  });
  await patchDocument(`distributors/${shopId}/products/p00`, { promotedUntil: endsAt });
}

const products = (page: Page) => page.getByRole('list', { name: 'Productos del pedido' });
const promotionPath = (shopId: string) => `distributors/${shopId}/promotions/o00`;

test('the customer orders with a promotion; driver and central see the same total and its name, and cancelling gives the units back', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  await publishPromotion(shop.id, shop.founder.uid);
  await approveShiftOf(shop, 'uno');
  const { actor: customer, account } = await customerOf(actors, shop, testInfo);
  const central = await staffOf(actors, shop, 'central', '/central');
  const driver = await staffOf(actors, shop, 'uno', '/reparto');

  // The form shows the offer on the product and the discounted total before sending.
  await customer.page.goto(`/d/${shop.slug}/pedir?c=p00-refill-2`);
  await expect(customer.page.getByText(TITLE).first()).toBeVisible();
  await expect(customer.page.getByText('Ahorras S/ 20.00 con ofertas.').first()).toBeVisible();
  await untilNoPendingOrders(driver.page);
  const orderId = await sendOrderTo(customer.page, shop, 'p00-refill-2');

  // The confirmation reads the frozen order: the list price struck through, the offer, the total.
  const receipt = products(customer.page);
  await expect(receipt.getByText('Oferta', { exact: true })).toBeVisible();
  await expect(receipt.getByText(NAMED)).toBeVisible();
  await expect(receipt.getByText('Antes S/ 100.00')).toBeAttached();
  await expect(customer.page.getByText(FROZEN).first()).toBeVisible();
  await expect(customer.page.getByText('Ahorras S/ 20.00 con ofertas.')).toBeVisible();

  // The driver sees the same total on the order to take.
  await expect(h1(driver.page, 'Tu reparto.')).toBeVisible();
  await expect(pendingCards(driver.page)).toHaveCount(1);
  await expect(pendingCards(driver.page).first()).toContainText(FROZEN);
  // Once taken, the lines it carries name the offer.
  await pendingCards(driver.page)
    .first()
    .getByRole('button', { name: /^Aceptar/ })
    .click();
  await expect(carrying(driver.page, 'Por salir')).toBeVisible();
  await expect(products(driver.page).getByText(TITLE)).toBeVisible();

  // The central opens it from the board: the same lines, the offer by name and the same total.
  await central.page.goto('/central/pedidos');
  await boardRow(central.page, account.displayName).click();
  const detail = products(central.page);
  await expect(detail.getByText('Oferta', { exact: true })).toBeVisible();
  await expect(detail.getByText(NAMED)).toBeVisible();
  await expect(central.page.getByText(FROZEN).first()).toBeVisible();

  // What the screens say is what was stored, and the promotion counted its units.
  expect(await readDocument(orderPath(shop, orderId))).toMatchObject({
    totalCents: 8000,
    lines: [
      {
        productId: 'p00',
        quantity: 2,
        listPriceCents: 5000,
        unitPriceCents: 4000,
        discountCents: 2000,
        promotionId: 'o00',
        promotionTitle: TITLE,
      },
    ],
  });
  expect(await readDocument(promotionPath(shop.id))).toMatchObject({
    soldUnits: 2,
    lastOrderId: orderId,
  });

  // The central cancels it, with the driver already on it: the offer gets its 2 units back.
  await central.page.getByRole('button', { name: 'Cancelar pedido' }).click();
  await central.page.getByRole('radio', { name: 'Sin stock' }).click();
  await central.page.getByRole('button', { name: 'Cancelar pedido' }).click();
  await central.page
    .getByRole('group', { name: /¿Cancelar este pedido\?/ })
    .getByRole('button', { name: 'Cancelar pedido' })
    .click();
  await expect(central.page.getByText(/^Cancelaste #/)).toBeVisible();
  expect(await readDocument(promotionPath(shop.id))).toMatchObject({
    soldUnits: 0,
    lastCancelledOrderId: orderId,
  });
  expect([customer.errors, central.errors, driver.errors].flat()).toEqual([]);
});

test('the customer cancels an order with a promotion and the offer gets its units back', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  await publishPromotion(shop.id, shop.founder.uid);
  const { actor: customer } = await customerOf(actors, shop, testInfo);

  const orderId = await sendOrderTo(customer.page, shop, 'p00-refill-2');
  await expect(products(customer.page).getByText(NAMED)).toBeVisible();
  expect(await readDocument(promotionPath(shop.id))).toMatchObject({ soldUnits: 2 });

  await customer.page.getByRole('button', { name: 'Cancelar pedido' }).click();
  await customer.page
    .getByRole('group', { name: '¿Cancelar este pedido? No tiene costo.' })
    .getByRole('button', { name: 'Cancelar pedido' })
    .click();
  await expect(customer.page.getByText('Cancelaste tu pedido.').first()).toBeVisible();
  expect(await readDocument(promotionPath(shop.id))).toMatchObject({
    soldUnits: 0,
    lastCancelledOrderId: orderId,
  });
  expect(customer.errors).toEqual([]);
});

// User 2026-12-13: a promotion the app cannot read (here a slot with corrupt data) makes the list
// of promotions fail; the call is still taken, at list price, and the notice says so.
test('the promotions do not load: the central registers the phone order at list price, as shown', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  await publishPromotion(shop.id, shop.founder.uid);
  await writeDocument(`distributors/${shop.id}/promotions/o05`, { title: 7 });
  const central = await staffOf(actors, shop, 'central', '/central');
  const { page } = central;
  await stubMapServices(page);
  await page.goto('/central/pedidos');
  await expect(page.getByText(/^Actualizado /)).toBeVisible();

  await page.getByRole('button', { name: 'Pedido por teléfono', exact: true }).click();
  await expect(
    page.getByText(
      'No se pudieron cargar las promociones. Puedes registrar el pedido a precio de lista: el total que ves es el que se guarda.',
      { exact: false },
    ),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Volver a cargar las promociones' })).toBeVisible();
  await page.getByLabel('Nombre de quien llama').fill('Llamada Sin Ofertas');
  await page.getByLabel('Celular').fill('900 000 073');
  await page.getByLabel('Dirección', { exact: true }).fill('Jr. Lista 12');
  const refill = 'Balón 10 kg Marca Flujo, recarga';
  await page.getByRole('button', { name: `Agregar ${refill}` }).click();
  await page
    .getByRole('group', { name: refill })
    .getByRole('button', { name: 'Agregar uno' })
    .click();
  // Two refills at list price: no offer applies, and this is the total that is saved.
  await expect(page.getByText('S/ 100.00').last()).toBeVisible();
  await placePin(page, `${shop.plant.latitude}, ${shop.plant.longitude}`);
  await page.getByLabel('Ya le avisé a la persona que sus datos se anotan.').check();
  await page.getByRole('button', { name: 'Registrar pedido' }).click();
  await expect(page.getByText(/^Registraste el pedido #/)).toBeVisible();

  const orderId = await findDocumentId(
    `distributors/${shop.id}/orderContacts`,
    'customerName',
    'Llamada Sin Ofertas',
  );
  expect(await readDocument(`distributors/${shop.id}/orders/${orderId}`)).toMatchObject({
    totalCents: 10_000,
    lines: [{ quantity: 2, unitPriceCents: 5000, promotionId: null, promotionTitle: null }],
  });
  expect(await readDocument(promotionPath(shop.id))).toMatchObject({ soldUnits: 0 });
  expect(central.errors).toEqual([]);
});
