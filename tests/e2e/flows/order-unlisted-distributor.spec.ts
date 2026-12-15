// A customer with an open order keeps seeing it, and keeps the right to cancel it, when the
// distributor stops being listed (PLAN §11, 2026-10-16). Somebody else's order stays hidden.
import { expect, test } from '@playwright/test';
import { createTestAccount, patchDocument, uniqueTag } from '../support/emulator-admin';
import { ORDER_BUTTON, orderIdOf, signInNewCustomer } from '../support/customer-order';
import { saveAddress, stubMapServices } from '../support/order-fixtures';
import { ownDistributor } from '../support/own-distributor';
import { signInAs } from '../support/sign-in';
import { dismissStorageNotice } from '../support/storage-notice';

test.skip(
  process.env.E2E_EMULATORS !== 'true' || process.env.E2E_ORDERS === 'closed',
  'Needs the seeded emulators with ordering open: run with E2E_EMULATORS=true',
);
test.slow();

const UNLISTED = 'Esta distribuidora no está atendiendo por Hornilla ahora.';

// Its own distributor: suspending a seeded one would close it under the tests running at the
// same time in other workers.
test('an order stays readable and cancellable once its distributor is suspended', async ({
  page,
  browser,
}, testInfo) => {
  const tag = uniqueTag(testInfo);
  const shop = await ownDistributor(tag, {
    products: [{ id: 'p00', brand: 'Marca Flujo', weightKg: 10, refillPriceCents: 5000 }],
  });
  await dismissStorageNotice(page);
  await stubMapServices(page);
  const account = await createTestAccount(`${tag}-cliente`);
  await saveAddress(account, { lat: shop.plant.latitude, lng: shop.plant.longitude });
  await signInAs(page, account, '/inicio');
  await page.goto(`/d/${shop.slug}/pedir?c=p00-refill-1`);
  await expect(page.getByRole('radio', { name: /Casa/ })).toBeChecked();
  const send = page.getByRole('button', { name: ORDER_BUTTON, exact: true });
  await expect(send).toBeEnabled();
  await send.click();
  await expect(page.getByRole('heading', { level: 1, name: 'Pedido enviado.' })).toBeVisible();
  const id = orderIdOf(page);
  const orderPath = `/pedidos/${id}?d=${shop.slug}`;

  // What a suspension does: the control document and the flag the public profile follows.
  await patchDocument(`distributors/${shop.id}/private/control`, { status: 'suspended' });
  await patchDocument(`distributors/${shop.id}`, { acceptingOrders: false });

  await page.goto(orderPath);
  await expect(page.getByRole('heading', { level: 1, name: 'Pedido enviado.' })).toBeVisible();
  await expect(page.getByText(UNLISTED).first()).toBeVisible();
  const said = await page.locator('body').innerText();
  expect(said).not.toContain(shop.name);
  await expect(page.getByRole('link', { name: /Libro de Reclamaciones/ })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Contacto y reclamos' })).toBeVisible();
  if (process.env.SHOT_DIR) {
    await page.screenshot({ path: `${process.env.SHOT_DIR}/unlisted-order.png`, fullPage: true });
  }

  // The history keeps the order too.
  await page.goto(`/pedidos?d=${shop.slug}`);
  await expect(page.getByRole('heading', { name: 'Tu pedido en curso' })).toBeVisible();

  // Somebody else's order is as missing as before.
  const other = await browser.newContext();
  const otherPage = await other.newPage();
  await dismissStorageNotice(otherPage);
  await stubMapServices(otherPage);
  await signInAs(otherPage, await createTestAccount(`${tag}-otro`), '/inicio');
  await otherPage.goto(orderPath);
  await expect(
    otherPage.getByRole('heading', { level: 1, name: 'No encontramos este pedido.' }),
  ).toBeVisible();
  await other.close();

  // The customer cancels it.
  await page.goto(orderPath);
  await page.getByRole('button', { name: 'Cancelar pedido' }).click();
  await page
    .getByRole('group', { name: '¿Cancelar este pedido? No tiene costo.' })
    .getByRole('button', { name: 'Cancelar pedido' })
    .click();
  await expect(page.getByRole('heading', { level: 1, name: 'Pedido cancelado.' })).toBeVisible();
  expect(orderIdOf(page)).toBe(id);
  await expect(page.getByRole('button', { name: /Pedir lo mismo/ })).toHaveCount(0);
});

test('a link nobody has is still "not found"', async ({ page }, testInfo) => {
  await dismissStorageNotice(page);
  await signInNewCustomer(page, testInfo);
  await page.goto('/pedidos/abc?d=no-existe-esta');
  await expect(
    page.getByRole('heading', { level: 1, name: 'No encontramos este pedido.' }),
  ).toBeVisible();
});
