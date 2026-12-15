// PLAN 4.2: ordering is closed to the public until the launch requirements are met. This runs
// against the build every real deployment is made as (E2E_ORDERS=closed): the page of a
// distributor is what it has always been and the order route cannot be used, even typed.
import { expect, test } from '@playwright/test';
import { dismissStorageNotice } from '../support/storage-notice';
import { NORTE_PATH } from '../support/order-fixtures';

test.skip(
  process.env.E2E_EMULATORS !== 'true' || process.env.E2E_ORDERS !== 'closed',
  'Needs the seeded emulators and the closed build: run with E2E_EMULATORS=true E2E_ORDERS=closed',
);

test.beforeEach(async ({ page }) => {
  await dismissStorageNotice(page);
});

test('the page of a distributor keeps calling and writing as its action', async ({
  page,
  isMobile,
}) => {
  await page.goto(NORTE_PATH);
  await expect(page.getByRole('heading', { level: 1, name: 'Gas Demo Norte' })).toBeVisible();

  await expect(page.getByRole('link', { name: 'Hacer un pedido' })).toHaveCount(0);
  await expect(page.locator('a[href$="/pedir"]')).toHaveCount(0);
  if (!isMobile) {
    await expect(page.getByText('Pedir desde Hornilla llega pronto.')).toBeVisible();
  }
  await expect(page.getByRole('link', { name: /WhatsApp/ }).first()).toBeVisible();
});

test('the order route says it is not open and shows no form, even typed by hand', async ({
  page,
}) => {
  await page.goto(`${NORTE_PATH}/pedir?c=p00-refill-2`);

  await expect(
    page.getByRole('heading', { level: 1, name: 'Los pedidos todavía no están abiertos.' }),
  ).toBeVisible();
  await expect(
    page.getByText('Pedir desde Hornilla se abre cuando se cumplan los requisitos de lanzamiento.'),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Hacer pedido' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Agregar / })).toHaveCount(0);
});
