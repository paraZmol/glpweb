import { expect, type Page } from '@playwright/test';
import { runOncePerActorDevices, test } from '../support/actors';
import { patchDocument, readDocument, writeDocument } from '../support/emulator-admin';
import {
  approveShiftOf,
  boardRow,
  customerOf,
  h1,
  orderPath,
  ownShop,
  pendingCards,
  sendOrderTo,
  staffOf,
} from '../support/own-shop-orders';

test.skip(
  process.env.E2E_EMULATORS !== 'true' || process.env.E2E_ORDERS === 'closed',
  'Needs the seeded emulators with ordering open: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();
// Three people, each loading the app cold.
test.slow();

// PLAN 4.2 (user 2026-12-13): a promotion of the distributor applies to the order by itself, its
// price is frozen in the order, and the driver and the central read the same total the customer
// accepted. The own shop sells its 10 kg refill at S/ 50.00; "S/ 10 menos" leaves it at S/ 40.00,
// at most 2 per order.

const DAY_MS = 24 * 60 * 60 * 1000;
const FROZEN = 'S/ 80.00';

/** "S/ 10 menos" on the refill of p00, live since a minute ago, with the price lock of p00. */
async function publishPromotion(shopId: string, founderUid: string) {
  const now = new Date();
  const endsAt = new Date(now.getTime() + 7 * DAY_MS);
  await writeDocument(`distributors/${shopId}/promotions/o00`, {
    title: 'S/ 10 menos',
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

test('the customer orders with a promotion, and the driver and the central see the same frozen total', async ({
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
  await expect(customer.page.getByText('S/ 10 menos').first()).toBeVisible();
  await expect(customer.page.getByText('Ahorras S/ 20.00 con ofertas.').first()).toBeVisible();
  const orderId = await sendOrderTo(customer.page, shop, 'p00-refill-2');

  // The confirmation reads the frozen order: the list price struck through, the offer, the total.
  const receipt = products(customer.page);
  await expect(receipt.getByText('Oferta', { exact: true })).toBeVisible();
  await expect(receipt.getByText('Antes S/ 100.00')).toBeAttached();
  await expect(customer.page.getByText(FROZEN).first()).toBeVisible();
  await expect(customer.page.getByText('Ahorras S/ 20.00 con ofertas.')).toBeVisible();

  // The driver sees the same total on the order to take.
  await expect(h1(driver.page, 'Tu reparto.')).toBeVisible();
  await expect(pendingCards(driver.page)).toHaveCount(1);
  await expect(pendingCards(driver.page).first()).toContainText(FROZEN);

  // The central opens it from the board: the same lines, the offer and the same total.
  await central.page.goto('/central/pedidos');
  await boardRow(central.page, account.displayName).click();
  const detail = products(central.page);
  await expect(detail.getByText('Oferta', { exact: true })).toBeVisible();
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
      },
    ],
  });
  expect(await readDocument(`distributors/${shop.id}/promotions/o00`)).toMatchObject({
    soldUnits: 2,
    lastOrderId: orderId,
  });
  expect([customer.errors, central.errors, driver.errors].flat()).toEqual([]);
});
