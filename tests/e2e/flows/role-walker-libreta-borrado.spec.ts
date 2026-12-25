// role-walker: walk of 2026-12-23 before merging fase-4/libreta-borrado. Two LOW findings, fixed
// in fase-4/foco-visible (2026-12-25). EVERYTHING IS INVENTED.
import { expect } from '@playwright/test';
import { SEED_DISTRIBUTORS, SEED_USERS } from '../../seed/data';
import { PHONE, runOncePerActorDevices, test } from '../support/actors';
import {
  createTestAccount,
  deleteDocument,
  uniqueAutoId,
  uniqueTag,
  writeDocument,
} from '../support/emulator-admin';
import { stubMapServices } from '../support/order-fixtures';
import { ownShop } from '../support/own-shop-orders';
import { signInAs } from '../support/sign-in';
import { dismissStorageNotice } from '../support/storage-notice';

test.skip(
  process.env.E2E_EMULATORS !== 'true' || process.env.E2E_ORDERS === 'closed',
  'Needs the seeded emulators with ordering open: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();

test('after "Entendido" on the card-gone notice the keyboard is not left on the page', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  const number = '900000081';
  const path = `distributors/${shop.id}/customers/${number}`;
  const at = new Date(Date.now() - 3_600_000);
  const by = shop.founder.uid;
  await writeDocument(path, {
    phone: number,
    name: 'Z. Ficha Paseo',
    addressLine: 'Av. Ficha 3',
    reference: null,
    point: { lat: shop.plant.latitude, lng: shop.plant.longitude },
    pointBy: by,
    pointAt: at,
    updatedBy: by,
    updatedAt: at,
    consentBy: by,
    consentAt: at,
    lastOrderAt: at,
  });
  const { page } = await actors.open(PHONE);
  await stubMapServices(page);
  await signInAs(page, shop.person('central'), '/central');
  await page.goto('/central/pedidos');
  await page.getByRole('button', { name: 'Pedido por teléfono', exact: true }).click();
  await page.getByLabel('Celular').fill(number);
  await page.getByRole('button', { name: /^Usar los datos de/ }).click();
  await page.getByLabel('Guardar en la libreta de clientes').check();
  await page.getByRole('button', { name: 'Agregar Balón 10 kg Marca Flujo, recarga' }).click();
  await page.getByLabel('Ya le avisé a la persona que sus datos se anotan.').check();
  await deleteDocument(path);
  await page.getByRole('button', { name: 'Registrar pedido' }).click();
  const understood = page.getByRole('button', { name: 'Entendido' });
  await understood.focus();
  await page.keyboard.press('Enter');
  await expect(understood).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 2, name: /^Pedido #/ })).toBeFocused();
});

test('/unirme opened offline stops asking for internet once it is back', async ({
  browser,
}, testInfo) => {
  test.fail(true, 'BAJO 2026-12-23: online again it still reads "necesitas internet"');
  const { a: A } = SEED_DISTRIBUTORS;
  const code = uniqueAutoId('Walk');
  const now = new Date();
  await writeDocument(`distributors/${A.id}/invites/${code}`, {
    role: 'driver',
    email: null,
    distributorName: A.name,
    invitedByName: SEED_USERS.ownerA.displayName,
    status: 'pending',
    createdBy: A.members[0].user.uid,
    createdAt: now,
    updatedAt: now,
  });
  const context = await browser.newContext({ ...PHONE, serviceWorkers: 'allow' });
  await dismissStorageNotice(context);
  const page = await context.newPage();
  await signInAs(page, await createTestAccount(uniqueTag(testInfo)), '/inicio');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await context.setOffline(true);
  await page.goto(`/unirme#d=${A.id}&c=${code}`);
  await expect(page.getByRole('heading', { name: 'Sin conexión.' })).toBeVisible();
  await context.setOffline(false);
  // Either the invitation loads by itself or the text stops blaming the connection.
  await expect(page.getByText('necesitas internet', { exact: false })).toHaveCount(0, {
    timeout: 8_000,
  });
  await context.close();
});
