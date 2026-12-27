import { expect, type Page } from '@playwright/test';
import { DESKTOP, PHONE, runOncePerActorDevices, test } from '../support/actors';
import { placePin } from '../support/central-pin';
import { patchDocument, readDocument, writeDocument } from '../support/emulator-admin';
import { stubMapServices } from '../support/order-fixtures';
import {
  approveShiftOf,
  carrying,
  customerOf,
  h1,
  ownShop,
  pendingCards,
  sendOrderTo,
  staffOf,
  untilNoPendingOrders,
} from '../support/own-shop-orders';
import { signInAs } from '../support/sign-in';

test.skip(
  process.env.E2E_EMULATORS !== 'true' || process.env.E2E_ORDERS === 'closed',
  'Needs the seeded emulators with ordering open: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();
test.slow();

// PLAN 4.9: the book of customers. The central keeps a caller with the order, the next call
// fills itself in, the driver at the door of a phone order saves its point, and the book edits
// and deletes. EVERYTHING HERE IS INVENTED.

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const INFORMED = 'Ya le avisé a la persona que sus datos se anotan.';
const SAVE = 'Guardar en la libreta de clientes';
const CALLER = { name: 'Z. Libreta Flujo', phone: '900000073', address: 'Jr. Libreta 12' };
const DOOR_BUTTON = 'Estoy en la puerta: guardar este punto';
const SAVED_LINK = 'Cómo llegar al punto guardado';
const MONTH_MS = 31 * 24 * 60 * 60 * 1000;
const CLEARED = 'Quitamos los datos de la ficha anterior.';

/** A card of the book written straight into the emulator, as the office would have saved it. */
function cardOf(shop: { founder: { uid: string } }, phone: string, name: string, at: Date) {
  return {
    phone,
    name,
    addressLine: 'Av. Ficha 3',
    reference: null,
    point: null,
    pointBy: null,
    pointAt: null,
    updatedBy: shop.founder.uid,
    updatedAt: at,
    consentBy: shop.founder.uid,
    consentAt: at,
    lastOrderAt: at,
  };
}

async function openPhoneOrder(page: Page) {
  await page.getByRole('button', { name: 'Pedido por teléfono', exact: true }).click();
  await expect(page.getByLabel('Nombre de quien llama')).toBeFocused();
}

test('a caller kept in the book fills the next call, and the driver at the door saves its point', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  await approveShiftOf(shop, 'uno');
  const central = await staffOf(actors, shop, 'central', '/central');
  const driver = await staffOf(actors, shop, 'uno', '/reparto');
  const door = { latitude: shop.plant.latitude + 0.002, longitude: shop.plant.longitude + 0.001 };
  await driver.context.grantPermissions(['geolocation']);
  await driver.context.setGeolocation(door);
  await stubMapServices(central.page);
  await central.page.goto('/central/pedidos');
  await expect(h1(driver.page, 'Tu reparto.')).toBeVisible();
  // Loaded board, so the order below has to arrive live.
  await expect(driver.page.getByText('No hay pedidos por tomar.')).toBeVisible();

  // First call: the person says yes to the book, so the box is ticked (it starts unticked).
  await openPhoneOrder(central.page);
  await central.page.getByLabel('Nombre de quien llama').fill(CALLER.name);
  await central.page.getByLabel('Celular').fill(CALLER.phone);
  await central.page.getByLabel('Dirección', { exact: true }).fill(CALLER.address);
  await central.page.getByLabel('Referencia (opcional)').fill('Reja negra');
  await button(central.page, 'Agregar Balón 10 kg Marca Flujo, recarga').click();
  await placePin(central.page, `${shop.plant.latitude}, ${shop.plant.longitude}`);
  await central.page.getByLabel(INFORMED).check();
  await expect(central.page.getByLabel(SAVE)).not.toBeChecked();
  await central.page.getByLabel(SAVE).check();
  await button(central.page, 'Registrar pedido').click();
  await expect(central.page.getByText(/^Registraste el pedido #/)).toBeVisible();
  const cardPath = `distributors/${shop.id}/customers/${CALLER.phone}`;
  expect(await readDocument(cardPath)).toMatchObject({
    name: CALLER.name,
    addressLine: CALLER.address,
    reference: 'Reja negra',
  });
  // PLAN 4.9: a point is saved again 30 s after the last one at the soonest; the call was not now.
  await patchDocument(cardPath, { pointAt: new Date(Date.now() - 60_000) });

  // The driver takes it to the door and saves the point there with one tap: why it takes the
  // location is written under the button before the browser asks (docs/legal §3b).
  await pendingCards(driver.page)
    .first()
    .getByRole('button', { name: /^Aceptar/ })
    .click();
  await expect(button(driver.page, /Estoy en la puerta/)).toHaveCount(0);
  await button(driver.page, 'Voy en camino').click();
  await button(driver.page, 'Llegué').click();
  await expect(carrying(driver.page, 'Llegaste')).toBeVisible();
  await expect(
    driver.page.getByText(/^Úsalo solo frente a la puerta de este cliente\. Hornilla toma/),
  ).toBeVisible();
  await button(driver.page, DOOR_BUTTON).click();
  await expect(
    driver.page.getByText(/^Punto guardado\. .+ lo usará para sus próximas/),
  ).toBeVisible();
  await expect(button(driver.page, /^Entregado/)).toBeVisible();
  await expect
    .poll(async () => (await readDocument(cardPath))?.point)
    .toEqual({ lat: door.latitude, lng: door.longitude });

  // The next call: the name was typed first, so using the card asks before replacing it.
  await openPhoneOrder(central.page);
  await central.page.getByLabel('Nombre de quien llama').fill('Otra persona');
  await central.page.getByLabel('Celular').fill('900 000 073');
  await expect(central.page.getByText(/Este número está en la libreta/)).toBeVisible();
  await button(central.page, `Usar los datos de ${CALLER.name}`).click();
  await button(central.page, 'Reemplazar').click();
  await expect(central.page.getByLabel('Nombre de quien llama')).toHaveValue(CALLER.name);
  await expect(central.page.getByLabel('Dirección', { exact: true })).toHaveValue(CALLER.address);
  await expect(central.page.getByLabel('Referencia (opcional)')).toHaveValue('Reja negra');
  await expect(central.page.getByText(/^Coordenadas: /)).toBeVisible();
  await expect(central.page.getByText(/compáralos con lo que diga la persona/)).toBeVisible();
  expect([central, driver].flatMap((person) => person.errors)).toEqual([]);
});

test('the owner edits and deletes a card in the book, and a driver cannot open it', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  const phone = '900000074';
  const cardPath = `distributors/${shop.id}/customers/${phone}`;
  const oldPath = `distributors/${shop.id}/customers/900000075`;
  await writeDocument(cardPath, cardOf(shop, phone, 'Z. Ficha Flujo', new Date()));
  // Legal §3b: a card 12 months without orders is marked, and the office deletes it.
  const yearAgo = new Date(Date.now() - 13 * MONTH_MS);
  await writeDocument(oldPath, cardOf(shop, '900000075', 'Z. Ficha Vieja', yearAgo));
  const owner = await actors.open(DESKTOP);
  await signInAs(owner.page, shop.founder, '/central');
  await owner.page.goto('/central/pedidos');
  await button(owner.page, 'Libreta').click();
  await expect(owner.page.getByRole('heading', { name: /^Libreta de clientes de / })).toBeVisible();
  await button(owner.page, 'Vencidas (1)').click();
  const rows = owner.page.getByRole('list', { name: 'Fichas de la libreta' }).getByRole('listitem');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('Vencida');
  const editOld = button(owner.page, 'Editar la ficha de Z. Ficha Vieja');
  await editOld.click();
  await expect(
    owner.page.getByText(/^Sin pedidos desde .+ Si ya no te pide, bórrala\.$/),
  ).toBeVisible();
  await button(owner.page, 'Cancelar').click();
  await expect(editOld).toBeFocused();
  await button(owner.page, 'Borrar la ficha de Z. Ficha Vieja').click();
  await button(owner.page, 'Borrar de la libreta').click();
  await expect.poll(() => readDocument(oldPath)).toBeNull();
  await expect(button(owner.page, /^Vencidas/)).toHaveCount(0);
  await button(owner.page, 'Editar la ficha de Z. Ficha Flujo').click();
  await owner.page.getByLabel('Referencia (opcional)').fill('Tercer piso');
  await button(owner.page, 'Guardar ficha').click();
  await expect(owner.page.getByText('Ficha guardada.')).toBeVisible();
  await expect(button(owner.page, 'Editar la ficha de Z. Ficha Flujo')).toBeFocused();
  await expect.poll(async () => (await readDocument(cardPath))?.reference).toBe('Tercer piso');

  await button(owner.page, 'Borrar la ficha de Z. Ficha Flujo').click();
  await button(owner.page, 'Borrar de la libreta').click();
  await expect(owner.page.getByText('Ficha borrada.').last()).toBeVisible();
  await expect.poll(() => readDocument(cardPath)).toBeNull();
  await expect(owner.page.getByText('La libreta está vacía.')).toBeVisible();

  const driver = await actors.open(PHONE);
  await signInAs(driver.page, shop.person('uno'), '/reparto');
  await driver.page.goto('/central/pedidos');
  await expect(h1(driver.page, 'Esta parte no es para tu cuenta.')).toBeVisible();
  await expect(driver.page.getByText('Libreta')).toHaveCount(0);
  expect([owner, driver].flatMap((person) => person.errors)).toEqual([]);
});

test('an order of the app never offers the door nor the saved point, even with a card of its phone', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  await approveShiftOf(shop, 'uno');
  const customer = await customerOf(actors, shop, testInfo);
  // A card of the same phone, with a point far from the pin of the order: an app order must not
  // lead to it (PLAN 4.9: the customer typed that phone, nobody checked it was theirs).
  const far = { lat: shop.plant.latitude + 0.003, lng: shop.plant.longitude + 0.003 };
  await writeDocument(`distributors/${shop.id}/customers/${customer.account.phone}`, {
    ...cardOf(shop, customer.account.phone, 'Z. Ficha Ajena', new Date()),
    point: far,
    pointBy: shop.founder.uid,
    pointAt: new Date(Date.now() - 60_000),
  });
  const driver = await staffOf(actors, shop, 'uno', '/reparto');
  await expect(h1(driver.page, 'Tu reparto.')).toBeVisible();
  await untilNoPendingOrders(driver.page);
  await sendOrderTo(customer.actor.page, shop);

  await pendingCards(driver.page)
    .first()
    .getByRole('button', { name: /^Aceptar/ })
    .click();
  await button(driver.page, 'Voy en camino').click();
  await button(driver.page, 'Llegué').click();
  await expect(carrying(driver.page, 'Llegaste')).toBeVisible();
  await expect(driver.page.getByRole('link', { name: /^Cómo llegar/ })).toHaveCount(1);
  await expect(button(driver.page, /Estoy en la puerta/)).toHaveCount(0);
  await expect(driver.page.getByRole('link', { name: new RegExp(SAVED_LINK) })).toHaveCount(0);
  await expect(button(driver.page, /^Entregado/)).toBeVisible();
  expect([customer.actor, driver].flatMap((person) => person.errors)).toEqual([]);
});

// ux-reviewer, 2026-12-22 (decision 22): after "Usar los datos" another mobile kept the data of the
// card, which "Guardar en la libreta" would have kept under that other number.
test('another mobile after using a card empties what the card filled in, the pin too', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  const card = {
    ...cardOf(shop, '900000076', 'Z. Ficha Otra', new Date()),
    reference: 'Portón azul',
    point: { lat: shop.plant.latitude + 0.001, lng: shop.plant.longitude },
  };
  await writeDocument(`distributors/${shop.id}/customers/900000076`, card);
  const central = await staffOf(actors, shop, 'central', '/central');
  await stubMapServices(central.page);
  await central.page.goto('/central/pedidos');
  await openPhoneOrder(central.page);
  const field = (label: string) => central.page.getByLabel(label, { exact: true });

  await field('Celular').fill('900000076');
  await button(central.page, 'Usar los datos de Z. Ficha Otra').click();
  await expect(field('Nombre de quien llama')).toHaveValue('Z. Ficha Otra');
  await expect(central.page.getByText(/^Coordenadas: /)).toBeVisible();
  await field('Referencia (opcional)').fill('Portón azul, segundo piso');
  // ux-reviewer, 2026-12-22: the form emptied itself in silence; a line under the field says so.
  const cleared = central.page.getByRole('status').filter({ hasText: CLEARED });
  await expect(cleared).toHaveCount(0);
  await field('Celular').fill('900000077');
  await expect(cleared).toBeVisible();

  await expect(field('Nombre de quien llama')).toHaveValue('');
  await expect(field('Dirección')).toHaveValue('');
  await expect(field('Referencia (opcional)')).toHaveValue('Portón azul, segundo piso');
  await expect(central.page.getByText(/^Coordenadas: /)).toHaveCount(0);
  expect(central.errors).toEqual([]);
});
