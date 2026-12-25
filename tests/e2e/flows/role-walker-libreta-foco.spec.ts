// role-walker: walk of 2026-12-25 before merging fase-4/libreta-borrado. On a phone, what the
// keyboard reaches must not stay under the bottom navigation bar (WCAG 2.4.11): the page keeps
// the bar's height free (`scroll-padding-bottom` on `html`, fase-4/foco-visible). And a phone
// order just registered hands the keyboard to its title. EVERYTHING IS INVENTED.
import { expect, type Page } from '@playwright/test';
import { PHONE, runOncePerActorDevices, test } from '../support/actors';
import { deleteDocument, writeDocument } from '../support/emulator-admin';
import { isInPlainView } from '../support/in-plain-view';
import { stubMapServices } from '../support/order-fixtures';
import { ownShop } from '../support/own-shop-orders';
import type { OwnDistributor } from '../support/own-distributor';
import { signInAs } from '../support/sign-in';
import { tabTo } from '../support/tab-to';

test.skip(
  process.env.E2E_EMULATORS !== 'true' || process.env.E2E_ORDERS === 'closed',
  'Needs the seeded emulators with ordering open: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();

const NUMBER = '900000081';

async function toCard(page: Page, shop: OwnDistributor) {
  const at = new Date(Date.now() - 120_000);
  const by = shop.founder.uid;
  await writeDocument(`distributors/${shop.id}/customers/${NUMBER}`, {
    phone: NUMBER,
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
  await stubMapServices(page);
  await signInAs(page, shop.person('central'), '/central');
  await page.goto('/central/pedidos');
}

test('the reference of a card reached with Tab is above the bottom bar', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  const { page } = await actors.open(PHONE);
  await toCard(page, shop);
  await page.getByRole('button', { name: 'Libreta', exact: true }).click();
  await page.getByRole('button', { name: /^Editar la ficha/ }).click();
  await expect(page.getByLabel('Nombre')).toBeVisible();
  const reference = page.getByLabel('Referencia (opcional)');
  await tabTo(page, reference);
  await expect.poll(() => isInPlainView(reference), { timeout: 3_000 }).toBe(true);
});

test('"Registrar pedido" reached with Tab is above the bottom bar', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  const { page } = await actors.open(PHONE);
  await toCard(page, shop);
  await page.getByRole('button', { name: 'Pedido por teléfono', exact: true }).click();
  await page.getByLabel('Celular').fill(NUMBER);
  await page.getByRole('button', { name: /^Usar los datos de/ }).click();
  await page.getByRole('button', { name: 'Agregar Balón 10 kg Marca Flujo, recarga' }).click();
  await page.getByLabel('Ya le avisé a la persona que sus datos se anotan.').check();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.getByLabel('Celular').focus();
  const register = page.getByRole('button', { name: 'Registrar pedido' });
  await tabTo(page, register);
  await expect.poll(() => isInPlainView(register), { timeout: 3_000 }).toBe(true);
});

const SMALL_PHONE = { ...PHONE, viewport: { width: 360, height: 640 } };
const SAVE_TO_BOOK = 'Guardar en la libreta de clientes';

/** Nothing more before "Registrar pedido": the notice of success, gone in a few seconds. */
async function asItIs() {
  return /^Registraste el pedido #/;
}

/** The card is saved again, then deleted mid-call: the notice that stays until «Entendido». */
async function cardGoneMeanwhile(page: Page, shop: OwnDistributor) {
  await page.getByLabel(SAVE_TO_BOOK).check();
  await deleteDocument(`distributors/${shop.id}/customers/${NUMBER}`);
  return /se borró mientras anotabas/;
}

const REGISTERED = [
  { look: '390 px, success', device: PHONE, before: asItIs },
  { look: '360×640, success', device: SMALL_PHONE, before: asItIs },
  { look: '390 px, card gone', device: PHONE, before: cardGoneMeanwhile },
  { look: '360×640, card gone', device: SMALL_PHONE, before: cardGoneMeanwhile },
];

for (const { look, device, before } of REGISTERED) {
  test(`a phone order just registered hands the keyboard to its title, its buttons in sight (${look})`, async ({
    actors,
  }, testInfo) => {
    const shop = await ownShop(testInfo);
    const { page } = await actors.open(device);
    await toCard(page, shop);
    await page.getByRole('button', { name: 'Pedido por teléfono', exact: true }).click();
    await page.getByLabel('Celular').fill(NUMBER);
    await page.getByRole('button', { name: /^Usar los datos de/ }).click();
    await page.getByRole('button', { name: 'Agregar Balón 10 kg Marca Flujo, recarga' }).click();
    await page.getByLabel('Ya le avisé a la persona que sus datos se anotan.').check();
    const notice = await before(page, shop);
    await page.getByRole('button', { name: 'Registrar pedido' }).click();
    await expect(page.getByText(notice)).toBeVisible();
    const title = page.getByRole('heading', { level: 2, name: /^Pedido #/ });
    await expect(title).toBeFocused();
    // The notice stays over the bottom of the screen, above the bar: it covers neither.
    await expect.poll(() => isInPlainView(title)).toBe(true);
    const assign = page.getByRole('button', { name: 'Asignar repartidor' });
    await expect.poll(() => isInPlainView(assign)).toBe(true);
  });
}
