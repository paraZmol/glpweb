// A customer with an open order keeps seeing it, and keeps the right to cancel it, when the
// distributor stops being listed (PLAN §11, 2026-10-16). Somebody else's order stays hidden.
import { expect, test } from '@playwright/test';
import {
  createTestAccount,
  patchDocument,
  readDocument,
  uniqueTag,
} from '../support/emulator-admin';
import { orderIdOf, sendOrder, signInNewCustomer } from '../support/customer-order';
import { NORTE, stubMapServices } from '../support/order-fixtures';
import { signInAs } from '../support/sign-in';
import { dismissStorageNotice } from '../support/storage-notice';

test.skip(
  process.env.E2E_EMULATORS !== 'true' || process.env.E2E_ORDERS === 'closed',
  'Needs the seeded emulators with ordering open: run with E2E_EMULATORS=true',
);
test.slow();

const PUBLIC = `distributors/${NORTE.id}`;
const CONTROL = `distributors/${NORTE.id}/private/control`;
const UNLISTED = 'Esta distribuidora no está atendiendo por Hornilla ahora.';

test('an order stays readable and cancellable once its distributor is suspended', async ({
  page,
  browser,
}, testInfo) => {
  await dismissStorageNotice(page);
  await signInNewCustomer(page, testInfo);
  const id = await sendOrder(page);
  const before = await readDocument(CONTROL);
  expect(before).not.toBeNull();

  // What a suspension does: the control document and the flag the public profile follows.
  await patchDocument(CONTROL, { status: 'suspended' });
  await patchDocument(PUBLIC, { acceptingOrders: false });
  try {
    await page.goto(`/pedidos/${id}?d=${NORTE.slug}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Pedido enviado.' })).toBeVisible();
    await expect(page.getByText(UNLISTED).first()).toBeVisible();
    const said = await page.locator('body').innerText();
    expect(said).not.toContain(NORTE.name);
    expect(said).not.toContain(NORTE.contactPhone);
    await expect(page.getByRole('link', { name: /Libro de Reclamaciones/ })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Contacto y reclamos' })).toBeVisible();
    if (process.env.SHOT_DIR) {
      await page.screenshot({ path: `${process.env.SHOT_DIR}/unlisted-order.png`, fullPage: true });
    }

    // The history keeps the order too.
    await page.goto(`/pedidos?d=${NORTE.slug}`);
    await expect(page.getByRole('heading', { name: 'Tu pedido en curso' })).toBeVisible();

    // Somebody else's order is as missing as before.
    const other = await browser.newContext();
    const otherPage = await other.newPage();
    await dismissStorageNotice(otherPage);
    await stubMapServices(otherPage);
    await signInAs(otherPage, await createTestAccount(uniqueTag(testInfo)), '/inicio');
    await otherPage.goto(`/pedidos/${id}?d=${NORTE.slug}`);
    await expect(
      otherPage.getByRole('heading', { level: 1, name: 'No encontramos este pedido.' }),
    ).toBeVisible();
    await other.close();

    // The customer cancels it.
    await page.goto(`/pedidos/${id}?d=${NORTE.slug}`);
    await page.getByRole('button', { name: 'Cancelar pedido' }).click();
    await page
      .getByRole('group', { name: '¿Cancelar este pedido? No tiene costo.' })
      .getByRole('button', { name: 'Cancelar pedido' })
      .click();
    await expect(page.getByRole('heading', { level: 1, name: 'Pedido cancelado.' })).toBeVisible();
    expect(orderIdOf(page)).toBe(id);
    await expect(page.getByRole('button', { name: /Pedir lo mismo/ })).toHaveCount(0);
  } finally {
    await patchDocument(CONTROL, { status: String(before?.status) });
    await patchDocument(PUBLIC, { acceptingOrders: true });
  }
});

test('a link nobody has is still "not found"', async ({ page }, testInfo) => {
  await dismissStorageNotice(page);
  await signInNewCustomer(page, testInfo);
  await page.goto('/pedidos/abc?d=no-existe-esta');
  await expect(
    page.getByRole('heading', { level: 1, name: 'No encontramos este pedido.' }),
  ).toBeVisible();
});
