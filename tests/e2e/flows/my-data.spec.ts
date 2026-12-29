// PLAN 10.2b-a: «Descargar mis datos» in «Tu cuenta». A customer with an order downloads the
// JSON its browser prepares; the file carries that order and nothing of another customer of the
// same distributor.
import { readFile } from 'node:fs/promises';
import { expect } from '@playwright/test';
import { test } from '../support/actors';
import { createTestAccount, uniqueAutoId, uniqueTag } from '../support/emulator-admin';
import { writeFinishedOrder } from '../support/order-fixtures';
import { ownDistributor } from '../support/own-distributor';
import { signInAs } from '../support/sign-in';
import { dismissStorageNotice } from '../support/storage-notice';

test.skip(
  process.env.E2E_EMULATORS !== 'true',
  'Needs the seeded emulators: run with E2E_EMULATORS=true',
);

const LINE = { productId: 'p00', quantity: 1, unitPriceCents: 4800, name: 'Balón 10 kg' };
/** The day in Peru, as the file name writes it. */
const limaDay = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date());

interface DownloadedOrder {
  path: string;
  customerUid: string;
  contact: { customerName: string } | null;
}

test('a customer downloads its data: its order is in the file, another customer is not', async ({
  page,
}, testInfo) => {
  await dismissStorageNotice(page);
  const tag = uniqueTag(testInfo);
  const [account, other] = await Promise.all([
    createTestAccount(tag),
    createTestAccount(`${tag}-otra`),
  ]);
  const shop = await ownDistributor(tag, {
    products: [{ id: 'p00', brand: 'Marca Uno', weightKg: 10, refillPriceCents: 4800 }],
  });
  const mine = uniqueAutoId('E2e');
  const theirs = uniqueAutoId('E2e');
  await writeFinishedOrder(shop, account, { id: mine, status: 'delivered', lines: [LINE] });
  await writeFinishedOrder(shop, other, { id: theirs, status: 'delivered', lines: [LINE] });

  await signInAs(page, account, '/inicio');
  await page.goto('/cuenta');
  const saved = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Descargar mis datos' }).click();
  const download = await saved;

  const fileName = `hornilla-mis-datos-${limaDay()}.json`;
  expect(download.suggestedFilename()).toBe(fileName);
  await expect(page.getByText(`Se guardó ${fileName}. Búscalo en Descargas.`)).toBeVisible();
  const text = await readFile(await download.path(), 'utf8');
  const file = JSON.parse(text) as { uid: string; orders: DownloadedOrder[] };
  expect(file.uid).toBe(account.uid);
  expect(file.orders).toHaveLength(1);
  expect(file.orders[0]?.path).toBe(`distributors/${shop.id}/orders/${mine}`);
  expect(file.orders[0]?.customerUid).toBe(account.uid);
  expect(file.orders[0]?.contact?.customerName).toBe(account.displayName);
  for (const foreign of [other.uid, other.email, other.displayName, theirs]) {
    expect(text).not.toContain(foreign);
  }

  // Guards of the free quota (provisional): the same visit saves the prepared file again; after a
  // reload, the same day, nothing is read.
  const again = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Descargar mis datos' }).click();
  expect((await again).suggestedFilename()).toBe(fileName);
  await page.reload();
  await page.getByRole('button', { name: 'Descargar mis datos' }).click();
  await expect(page.getByText('Ya descargaste tus datos hoy en este dispositivo.')).toBeVisible();
});
