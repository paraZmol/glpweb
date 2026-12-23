// role-walker
// Walk of 2026-12-22 (steps 4.8 and 4.9): the book of customers as every role, a permission lost
// with the screen open, two tabs at the door and what a person pastes into the search. The
// `test.fail` ones are findings of that walk: each turns green once fixed. EVERYTHING IS INVENTED.
import { expect, type Page } from '@playwright/test';
import { DESKTOP, PHONE, runOncePerActorDevices, test } from '../support/actors';
import {
  createTestAccount,
  patchDocument,
  readDocument,
  uniqueTag,
  writeDocument,
} from '../support/emulator-admin';
import { stubMapServices } from '../support/order-fixtures';
import {
  approveShiftOf,
  carrying,
  h1,
  ownShop,
  pendingCards,
  staffOf,
} from '../support/own-shop-orders';
import type { OwnDistributor } from '../support/own-distributor';
import { isInPlainView } from '../support/in-plain-view';
import { DENIED, directPatch, directRead, documents, tokenOf } from '../support/plant-walk';
import { signInAs, signInAsSeedUser, signInHere, signOutHere } from '../support/sign-in';

test.skip(
  process.env.E2E_EMULATORS !== 'true' || process.env.E2E_ORDERS === 'closed',
  'Needs the seeded emulators with ordering open: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();
test.slow();

const PHONE_NUMBER = '900000081';
const DOOR_BUTTON = 'Estoy en la puerta: guardar este punto';
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const cardPath = (shop: OwnDistributor) => `distributors/${shop.id}/customers/${PHONE_NUMBER}`;

/** A card of the book with a point, saved by the office two minutes ago. */
async function writeCard(shop: OwnDistributor, name = 'Z. Ficha Paseo') {
  const at = new Date(Date.now() - 120_000);
  const by = shop.founder.uid;
  await writeDocument(cardPath(shop), {
    phone: PHONE_NUMBER,
    name,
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
}

/** A phone order of the card's number, already in the hands of the driver `uno`. */
async function phoneOrderAtTheDoor(central: Page, driver: Page) {
  await stubMapServices(central);
  await central.goto('/central/pedidos');
  await central.getByRole('button', { name: 'Pedido por teléfono', exact: true }).click();
  await central.getByLabel('Celular').fill(PHONE_NUMBER);
  await button(central, /^Usar los datos de/).click();
  await button(central, 'Agregar Balón 10 kg Marca Flujo, recarga').click();
  await central.getByLabel('Ya le avisé a la persona que sus datos se anotan.').check();
  await button(central, 'Registrar pedido').click();
  await expect(central.getByText(/^Registraste el pedido #/)).toBeVisible();
  await expect(h1(driver, 'Tu reparto.')).toBeVisible();
  await button(driver, 'Actualizar').click();
  await pendingCards(driver)
    .first()
    .getByRole('button', { name: /^Aceptar/ })
    .click();
  await button(driver, 'Voy en camino').click();
  await button(driver, 'Llegué').click();
  await expect(carrying(driver, 'Llegaste')).toBeVisible();
}

test('nobody outside the office of A reaches its book, by the screen or by the rules', async ({
  actors,
}, testInfo) => {
  const a = await ownShop(testInfo);
  const b = await ownShop(testInfo);
  await writeCard(a);
  const centralB = await staffOf(actors, b, 'central', '/central');
  const driverA = await staffOf(actors, a, 'uno', '/reparto');
  const customer = await actors.open(PHONE);
  await signInAs(customer.page, await createTestAccount(uniqueTag(testInfo)), '/inicio');
  const admin = await actors.open(DESKTOP);
  await signInAsSeedUser(admin.page, 'admin');
  for (const { page } of [centralB, driverA, customer, admin]) {
    const token = await tokenOf(page);
    expect(await directRead(token, a.id, `customers/${PHONE_NUMBER}`)).toBe(DENIED);
    expect(await directRead(token, a.id, 'customers', 5)).toBe(DENIED);
  }
  await centralB.page.goto('/central/pedidos');
  await button(centralB.page, 'Libreta').click();
  await centralB.page.getByRole('searchbox').fill(PHONE_NUMBER);
  await expect(centralB.page.getByText('No hay ficha para 900 000 081.')).toBeVisible();
  for (const { page } of [driverA, customer]) {
    await page.goto('/central/pedidos');
    await expect(h1(page, 'Esta parte no es para tu cuenta.')).toBeVisible();
  }
  const visitor = await actors.open(PHONE);
  await visitor.page.goto('/central/pedidos');
  await expect(visitor.page).toHaveURL(/\/ingresar/);
});

test('suspended with the screens open: the book is only read and the door button goes', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  await approveShiftOf(shop, 'uno');
  await writeCard(shop);
  const central = await staffOf(actors, shop, 'central', '/central');
  const driver = await staffOf(actors, shop, 'uno', '/reparto');
  await phoneOrderAtTheDoor(central.page, driver.page);
  await expect(button(driver.page, DOOR_BUTTON)).toBeVisible();
  await button(central.page, 'Libreta').click();
  await button(central.page, /^Editar la ficha/).click();

  await patchDocument(`distributors/${shop.id}/private/control`, { status: 'suspended' });

  await expect(central.page.getByLabel('Nombre')).toBeDisabled();
  await expect(button(central.page, 'Guardar ficha')).toHaveCount(0);
  await expect(button(central.page, /^Borrar la ficha/)).toHaveCount(0);
  await expect(button(driver.page, DOOR_BUTTON)).toHaveCount(0);
  await driver.page.reload();
  await expect(carrying(driver.page, 'Llegaste')).toBeVisible();
  await expect(button(driver.page, DOOR_BUTTON)).toHaveCount(0);
  expect([central, driver].flatMap((person) => person.errors)).toEqual([]);
});

test('a number pasted with spaces in the search of the book is searched whole', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  const central = await staffOf(actors, shop, 'central', '/central');
  await central.page.goto('/central/pedidos');
  await button(central.page, 'Libreta').click();
  // Only the nine digits of a whole number offer to create the card.
  await central.page.getByRole('searchbox').fill('900 000 081');
  await expect(central.page.getByText('No hay ficha para 900 000 081.')).toBeVisible({
    timeout: 5_000,
  });
});

test('creating a card from the book reminds the office to ask the person first', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  const central = await staffOf(actors, shop, 'central', '/central');
  await stubMapServices(central.page);
  await central.page.goto('/central/pedidos');
  await button(central.page, 'Libreta').click();
  await central.page.getByRole('searchbox').fill(PHONE_NUMBER);
  await button(central.page, 'Crear ficha').click();
  await expect(central.page.getByLabel('Nombre')).toBeVisible();
  await expect(central.page.getByRole('checkbox')).not.toHaveCount(0, { timeout: 5_000 });
  // The box is required here: «Guardar ficha» says what is missing until it is ticked.
  await central.page.getByLabel('Nombre').fill('Z. Ficha Nueva');
  await button(central.page, 'Guardar ficha').click();
  const box = central.page.getByLabel('Guardar en la libreta de clientes');
  await expect(box).toBeFocused();
  await expect(box).toHaveAttribute('aria-invalid', 'true');
  await expect.poll(() => readDocument(cardPath(shop))).toBeNull();
  await box.check();
  await button(central.page, 'Guardar ficha').click();
  await expect(central.page.getByText('Ficha guardada.')).toBeVisible();
  expect(await readDocument(cardPath(shop))).toMatchObject({
    consentBy: shop.person('central').uid,
  });
});

test('a second tab at the door reads a time that is still to come', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  await approveShiftOf(shop, 'uno');
  await writeCard(shop);
  const central = await staffOf(actors, shop, 'central', '/central');
  const driver = await staffOf(actors, shop, 'uno', '/reparto');
  await driver.context.grantPermissions(['geolocation']);
  await driver.context.setGeolocation({
    latitude: shop.plant.latitude + 0.002,
    longitude: shop.plant.longitude,
  });
  await phoneOrderAtTheDoor(central.page, driver.page);
  const second = await driver.context.newPage();
  // This tab keeps the card as it first read it: coming back re-reads it (PLAN 4.9) and would
  // show the countdown instead, and whether that came before the tap was a race (2026-12-22).
  await second.addInitScript(() => {
    for (const type of ['focus', 'visibilitychange']) {
      window.addEventListener(type, (event) => event.stopImmediatePropagation(), true);
    }
  });
  await second.goto('/reparto');
  await expect(carrying(second, 'Llegaste')).toBeVisible();
  // The card comes after the order: read once the first tab saved, it would count down and the
  // tap would wait it out and save (CI, 2026-12-22). Enabled, its name without the countdown
  // ("Disponible en…"): it read the old one.
  await expect(second.getByRole('button', { name: DOOR_BUTTON, exact: true })).toBeEnabled();
  await button(driver.page, DOOR_BUTTON).click();
  await expect(driver.page.getByText(/^Punto guardado\./)).toBeVisible();
  expect((await readDocument(cardPath(shop)))?.pointBy).toBe(shop.person('uno').uid);

  await button(second, DOOR_BUTTON).click();
  // Too soon is a warning (a status), not an error: the point is there.
  const alert = second.getByRole('status').filter({ hasText: /se guardó hace unos segundos/ });
  await expect(alert).toBeVisible();
  const text = await alert.innerText();
  expect.soft(text).not.toContain('..');
  // The point was saved seconds ago: the next time cannot be before the minute we are in.
  const [, hour, minute, half] = /(\d{1,2}):(\d{2})\s*([ap])/.exec(text) ?? [];
  const said = ((Number(hour) % 12) + (half === 'p' ? 12 : 0)) * 60 + Number(minute);
  const now = await second.evaluate(() => new Date().getHours() * 60 + new Date().getMinutes());
  expect(said).toBeGreaterThanOrEqual(now);
});

test('a very long name stays inside the card being edited at 1440', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  await writeCard(shop, `Z. ${'Muylarga'.repeat(9)}`);
  const central = await staffOf(actors, shop, 'central', '/central');
  await stubMapServices(central.page);
  await central.page.goto('/central/pedidos');
  await button(central.page, 'Libreta').click();
  await button(central.page, /^Editar la ficha/).click();
  const heading = central.page.getByRole('heading', { level: 2, name: /^Z\. Muylarga/ });
  await expect(heading).toBeVisible();
  expect(await heading.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(
    1,
  );
});

// ux-reviewer, 2026-12-22: with a long book the editor, pinned at the top, was taller than the
// window and «Guardar ficha» could not be reached at 1440.
test('with many cards the editor at 1440 scrolls on its own and «Guardar ficha» is reached', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  await writeCard(shop);
  const others = Array.from(
    { length: 24 },
    (_, index) => `9000002${String(index).padStart(2, '0')}`,
  );
  await Promise.all(
    others.map((phone) =>
      writeDocument(`distributors/${shop.id}/customers/${phone}`, {
        phone,
        name: `Z. Ficha ${phone}`,
        addressLine: 'Av. Ficha 9',
        reference: null,
        point: null,
        pointBy: null,
        pointAt: null,
        updatedBy: shop.founder.uid,
        updatedAt: new Date(),
        consentBy: shop.founder.uid,
        consentAt: new Date(),
        lastOrderAt: new Date(),
      }),
    ),
  );
  const central = await staffOf(actors, shop, 'central', '/central');
  await stubMapServices(central.page);
  await central.page.goto('/central/pedidos');
  await button(central.page, 'Libreta').click();
  await button(central.page, /^Editar la ficha de Z\. Ficha Paseo/).click();
  const save = button(central.page, 'Guardar ficha');
  await expect(save).toBeVisible();
  const scrolled = () => central.page.evaluate(() => window.scrollY);
  const before = await scrolled();

  await save.scrollIntoViewIfNeeded();

  await expect.poll(() => isInPlainView(save)).toBe(true);
  // The editor scrolled, not the page: the list stays where it was.
  expect(await scrolled()).toBe(before);
});

// Last walk before merging 4.8 and 4.9 (2026-12-22); its five findings were fixed the same day.

test('nobody outside the office of A writes or deletes a card with a modified client', async ({
  actors,
}, testInfo) => {
  const a = await ownShop(testInfo);
  const b = await ownShop(testInfo);
  await writeCard(a);
  const centralB = await staffOf(actors, b, 'central', '/central');
  const driverA = await staffOf(actors, a, 'uno', '/reparto');
  const customer = await actors.open(PHONE);
  await signInAs(customer.page, await createTestAccount(uniqueTag(testInfo)), '/inicio');
  const admin = await actors.open(DESKTOP);
  await signInAsSeedUser(admin.page, 'admin');
  const name = { name: { stringValue: 'Z. Intruso' } };

  for (const { page } of [centralB, driverA, customer, admin]) {
    const token = await tokenOf(page);
    expect(await directPatch(token, cardPath(a), name)).toBe(DENIED);
    expect(await directPatch(token, `distributors/${a.id}/customers/900000085`, name)).toBe(DENIED);
    const removed = await fetch(`${documents()}/${cardPath(a)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(removed.status).toBe(DENIED);
  }

  await admin.page.goto('/central/pedidos?tab=libreta');
  await expect(h1(admin.page, 'Esta parte no es para tu cuenta.')).toBeVisible();
  expect((await readDocument(cardPath(a)))?.name).toBe('Z. Ficha Paseo');
});

test('another account in the same tab sees nothing of the book of the one before', async ({
  actors,
}, testInfo) => {
  const a = await ownShop(testInfo);
  const b = await ownShop(testInfo);
  await writeCard(a, 'Z. Secreta de A');
  const person = await actors.open(PHONE);
  const { page } = person;
  await signInAs(page, a.person('central'), '/central');
  const openBook = async () => {
    await page
      .getByRole('link', { name: /^Pedidos/ })
      .first()
      .click();
    await button(page, 'Libreta').click();
  };
  await openBook();
  await expect(page.getByRole('button', { name: /la ficha de Z\. Secreta de A/ })).toHaveCount(2);

  await page.getByRole('link', { name: 'Cuenta' }).first().click();
  await signOutHere(page);
  await page.goto('/ingresar');
  await signInHere(page, b.person('central'));
  await expect(page).toHaveURL(/\/central$/);
  await openBook();

  await expect(page.getByRole('searchbox')).toBeVisible();
  await expect(page.getByText('Z. Secreta de A')).toHaveCount(0);
  expect(person.errors).toEqual([]);
});

test('saving a card with no name takes the person to the name', async ({ actors }, testInfo) => {
  const shop = await ownShop(testInfo);
  const central = await actors.open(PHONE);
  await signInAs(central.page, shop.person('central'), '/central');
  await stubMapServices(central.page);
  await central.page.goto('/central/pedidos');
  await button(central.page, 'Libreta').click();
  await central.page.getByRole('searchbox').fill(PHONE_NUMBER);
  await button(central.page, 'Crear ficha').click();
  await central.page.getByLabel('Guardar en la libreta de clientes').check();
  await button(central.page, 'Guardar ficha').click();
  await expect(central.page.getByText('Completa este dato.')).toBeAttached();

  await expect(central.page.getByLabel('Nombre')).toBeFocused({ timeout: 3_000 });
  await expect.poll(() => isInPlainView(central.page.getByLabel('Nombre'))).toBe(true);
});

test('saving a new card with nothing done says every miss at once, from the name', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  const central = await actors.open(PHONE);
  await signInAs(central.page, shop.person('central'), '/central');
  await stubMapServices(central.page);
  await central.page.goto('/central/pedidos');
  await button(central.page, 'Libreta').click();
  await central.page.getByRole('searchbox').fill(PHONE_NUMBER);
  await button(central.page, 'Crear ficha').click();

  await button(central.page, 'Guardar ficha').click();

  const name = central.page.getByLabel('Nombre');
  await expect(name).toBeFocused();
  await expect(name).toHaveAttribute('aria-invalid', 'true');
  const box = central.page.getByLabel('Guardar en la libreta de clientes');
  await expect(box).toHaveAttribute('aria-invalid', 'true');
  await expect.poll(() => isInPlainView(name)).toBe(true);
});

test('«Vencidas» does not stay pressed over a card that is not expired', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  await writeCard(shop);
  const old = new Date(Date.now() - 400 * 86_400_000);
  await writeDocument(`distributors/${shop.id}/customers/900000082`, {
    phone: '900000082',
    name: 'Z. Ficha Vieja',
    addressLine: 'Av. Ficha 9',
    reference: null,
    point: null,
    pointBy: null,
    pointAt: null,
    updatedBy: shop.founder.uid,
    updatedAt: old,
    consentBy: shop.founder.uid,
    consentAt: old,
    lastOrderAt: old,
  });
  const central = await staffOf(actors, shop, 'central', '/central');
  await central.page.goto('/central/pedidos');
  await button(central.page, 'Libreta').click();
  await button(central.page, 'Vencidas (1)').click();
  await expect(button(central.page, 'Vencidas (1)')).toHaveAttribute('aria-pressed', 'true');
  await central.page.getByRole('searchbox').fill(PHONE_NUMBER);
  await expect(button(central.page, /^Editar la ficha de Z\. Ficha Paseo/)).toBeVisible();

  await expect(button(central.page, 'Vencidas (1)')).not.toHaveAttribute('aria-pressed', 'true', {
    timeout: 3_000,
  });
});

test('after saving the door point its link and its button say so without a reload', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  await approveShiftOf(shop, 'uno');
  await writeCard(shop);
  const central = await staffOf(actors, shop, 'central', '/central');
  const driver = await staffOf(actors, shop, 'uno', '/reparto');
  await driver.context.grantPermissions(['geolocation']);
  await driver.context.setGeolocation({
    latitude: shop.plant.latitude + 0.002,
    longitude: shop.plant.longitude,
  });
  await phoneOrderAtTheDoor(central.page, driver.page);
  await button(driver.page, DOOR_BUTTON).click();
  await expect(driver.page.getByText(/^Punto guardado\./)).toBeVisible();

  await expect(
    driver.page.getByRole('link', { name: /^Cómo llegar al punto guardado/ }),
  ).toBeVisible({ timeout: 5_000 });
});

test('the door button still says what it is while it counts down after a reload', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  await approveShiftOf(shop, 'uno');
  await writeCard(shop);
  const central = await staffOf(actors, shop, 'central', '/central');
  const driver = await staffOf(actors, shop, 'uno', '/reparto');
  await driver.context.grantPermissions(['geolocation']);
  await driver.context.setGeolocation({
    latitude: shop.plant.latitude + 0.002,
    longitude: shop.plant.longitude,
  });
  await phoneOrderAtTheDoor(central.page, driver.page);
  await button(driver.page, DOOR_BUTTON).click();
  await expect(driver.page.getByText(/^Punto guardado\./)).toBeVisible();
  await driver.page.reload();
  const counting = button(driver.page, /Disponible en \d+ s/);
  await expect(counting).toBeVisible();

  await expect(counting).toHaveAccessibleName(/punto/i, { timeout: 3_000 });
});

test('at 360x640 the refusal of the GPS is read whole above the delivery bar', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  await approveShiftOf(shop, 'uno');
  await writeCard(shop);
  const central = await staffOf(actors, shop, 'central', '/central');
  const driver = await staffOf(actors, shop, 'uno', '/reparto');
  await driver.page.setViewportSize({ width: 360, height: 640 });
  await phoneOrderAtTheDoor(central.page, driver.page);
  await driver.context.clearPermissions();
  await button(driver.page, DOOR_BUTTON).click();
  const refusal = driver.page.getByText(/^Tu celular no dejó usar la ubicación\./);
  await expect(refusal).toBeVisible();

  await expect.poll(() => isInPlainView(refusal), { timeout: 5_000 }).toBe(true);
});

test('at 360x640, with a long address, the refusal of the GPS is still read whole', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  await approveShiftOf(shop, 'uno');
  await writeCard(shop);
  await patchDocument(cardPath(shop), {
    addressLine: 'Av. Ficha 3 con una referencia bastante larga para el repartidor, interior 402',
    reference: 'Reja azul',
  });
  const central = await staffOf(actors, shop, 'central', '/central');
  const driver = await staffOf(actors, shop, 'uno', '/reparto');
  await driver.page.setViewportSize({ width: 360, height: 640 });
  await phoneOrderAtTheDoor(central.page, driver.page);
  await driver.context.clearPermissions();
  await button(driver.page, DOOR_BUTTON).click();
  const refusal = driver.page.getByText(/^Tu celular no dejó usar la ubicación\./);
  await expect(refusal).toBeVisible();

  await expect.poll(() => isInPlainView(refusal), { timeout: 5_000 }).toBe(true);
});
