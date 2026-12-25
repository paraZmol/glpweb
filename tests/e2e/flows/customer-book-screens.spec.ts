import { expect, type Page } from '@playwright/test';
import {
  type Actor,
  type Actors,
  DESKTOP,
  PHONE,
  runOncePerActorDevices,
  test,
} from '../support/actors';
import { placePin } from '../support/central-pin';
import {
  countDocuments,
  createTestAccount,
  readDocument,
  uniqueTag,
  writeDocument,
} from '../support/emulator-admin';
import { stubMapServices } from '../support/order-fixtures';
import type { OwnDistributor } from '../support/own-distributor';
import { isInPlainView } from '../support/in-plain-view';
import { approveShiftOf, carrying, h1, ownShop, pendingCards } from '../support/own-shop-orders';
import { signInAs } from '../support/sign-in';

test.skip(
  process.env.E2E_EMULATORS !== 'true' || process.env.E2E_ORDERS === 'closed',
  'Needs the seeded emulators with ordering open: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();
test.slow();

// PLAN 4.9, what the other specs of the book leave out: the office on a phone and in the dark,
// the box left unticked, a pin moved on purpose, the accuracy of the reading at the door and a
// caller with no card. EVERYTHING HERE IS INVENTED.

const PHONE_NUMBER = '900000091';
const INFORMED = 'Ya le avisé a la persona que sus datos se anotan.';
const SAVE = 'Guardar en la libreta de clientes';
const DOOR_BUTTON = 'Estoy en la puerta: guardar este punto';
const SAVED_LINK = 'Cómo llegar al punto guardado';
const SAVED = /^Punto guardado\./;
const HOUR_MS = 3_600_000;

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const cardPath = (shop: OwnDistributor) => `distributors/${shop.id}/customers/${PHONE_NUMBER}`;
const doorOf = (shop: OwnDistributor) => ({
  latitude: shop.plant.latitude + 0.002,
  longitude: shop.plant.longitude + 0.001,
});
const plantPoint = (shop: OwnDistributor) => ({
  lat: shop.plant.latitude,
  lng: shop.plant.longitude,
});

const LOOKS = [
  { look: 'phone 390, dark', device: { ...PHONE, colorScheme: 'dark' as const }, office: 'owner' },
  {
    look: 'phone 390, light',
    device: { ...PHONE, colorScheme: 'light' as const },
    office: 'central',
  },
  {
    look: 'desktop 1440, dark',
    device: { ...DESKTOP, colorScheme: 'dark' as const },
    office: 'central',
  },
];
type Look = (typeof LOOKS)[number];

/** Console errors and uncaught ones, of a page that must have none. */
function watchConsole(actor: Actor): string[] {
  const found = actor.errors;
  actor.page.on('console', (message) => {
    if (message.type() === 'error') found.push(message.text());
  });
  return found;
}

async function expectNoSideScroll(page: Page) {
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);
}

async function officeOf(
  actors: Actors,
  shop: OwnDistributor,
  { device, office }: Pick<Look, 'device' | 'office'>,
): Promise<Actor> {
  const actor = await actors.open(device);
  watchConsole(actor);
  await stubMapServices(actor.page);
  await signInAs(actor.page, office === 'owner' ? shop.founder : shop.person(office), '/central');
  await actor.page.goto('/central/pedidos');
  return actor;
}

async function seedCard(shop: OwnDistributor, name: string, phone = PHONE_NUMBER) {
  const at = new Date(Date.now() - HOUR_MS);
  await writeDocument(`distributors/${shop.id}/customers/${phone}`, {
    phone,
    name,
    addressLine: 'Av. Ficha 3',
    reference: null,
    point: plantPoint(shop),
    pointBy: shop.founder.uid,
    pointAt: at,
    updatedBy: shop.founder.uid,
    updatedAt: at,
    consentBy: shop.founder.uid,
    consentAt: at,
    lastOrderAt: at,
  });
}

/** How far the panel of the editor (it scrolls on its own on a desktop) is scrolled. */
const editorScroll = (page: Page) =>
  button(page, 'Guardar ficha').evaluate((save) => {
    let box = save.parentElement;
    while (box && getComputedStyle(box).overflowY !== 'auto') box = box.parentElement;
    return box?.scrollTop ?? -1;
  });

async function openCall(page: Page) {
  await page.getByRole('button', { name: 'Pedido por teléfono', exact: true }).click();
  await expect(page.getByLabel('Nombre de quien llama')).toBeFocused();
}

/** Registers the call; done when its order is stored (a toast of the call before may still show). */
async function registerCall(page: Page, shop: OwnDistributor) {
  const orders = `distributors/${shop.id}/orders`;
  const before = await countDocuments(orders);
  await button(page, 'Agregar Balón 10 kg Marca Flujo, recarga').click();
  await page.getByLabel(INFORMED).check();
  await button(page, 'Registrar pedido').click();
  await expect.poll(() => countDocuments(orders)).toBe(before + 1);
  await expect(page.getByLabel('Nombre de quien llama')).toHaveCount(0);
}

for (const entry of LOOKS) {
  test(`the ${entry.office} creates, finds, edits and deletes a card on a ${entry.look}`, async ({
    actors,
  }, testInfo) => {
    const shop = await ownShop(testInfo);
    const office = await officeOf(actors, shop, entry);
    const { page } = office;
    const name = 'Z. Ñandú Peña 🔥';

    await button(page, 'Libreta').click();
    await expect(page.getByText('La libreta está vacía.')).toBeVisible();
    await page.getByRole('searchbox').fill(PHONE_NUMBER);
    await button(page, 'Crear ficha').click();
    await page.getByLabel('Nombre', { exact: true }).fill(name);
    await page.getByLabel('Dirección (opcional)').fill('Jr. Ayacúcho 12');
    await placePin(page, `${shop.plant.latitude}, ${shop.plant.longitude}`);
    // Brought into view from below (the least scroll, as the keyboard and a click do), the consent
    // box stops above the pinned "Guardar ficha" of the desktop, never under it: a click there hit
    // the bar instead (CI, 2026-12-25).
    const consent = page.getByLabel(SAVE);
    await consent.evaluate((box) => box.scrollIntoView({ block: 'end' }));
    await expect.poll(() => isInPlainView(consent)).toBe(true);
    await consent.check();
    await expectNoSideScroll(page);
    await button(page, 'Guardar ficha').click();
    await expect(page.getByText('Ficha guardada.')).toBeVisible();
    await expect.poll(async () => (await readDocument(cardPath(shop)))?.name).toBe(name);
    const author = entry.office === 'owner' ? shop.founder.uid : shop.person(entry.office).uid;
    expect(await readDocument(cardPath(shop))).toMatchObject({
      consentBy: author,
      pointBy: author,
      point: plantPoint(shop),
    });
    await expectNoSideScroll(page);

    await button(page, `Editar la ficha de ${name}`).click();
    await page.getByLabel('Referencia (opcional)').fill('Portón añil');
    await button(page, 'Guardar ficha').click();
    await expect
      .poll(async () => (await readDocument(cardPath(shop)))?.reference)
      .toBe('Portón añil');

    await button(page, `Borrar la ficha de ${name}`).click();
    await button(page, 'Borrar de la libreta').click();
    await expect.poll(() => readDocument(cardPath(shop))).toBeNull();
    await expect(page.getByText('No hay ficha para 900 000 091.')).toBeVisible();
    expect(office.errors).toEqual([]);
  });
}

test('on a phone, the card fills the call; its point changes only if the pin is moved', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  await seedCard(shop, 'Z. Pin Movido');
  const before = await readDocument(cardPath(shop));
  const office = await officeOf(actors, shop, LOOKS[0]!);
  const { page } = office;

  await openCall(page);
  await page.getByLabel('Celular').fill(PHONE_NUMBER);
  await button(page, 'Usar los datos de Z. Pin Movido').click();
  await expect(page.getByLabel('Dirección', { exact: true })).toHaveValue('Av. Ficha 3');
  await expectNoSideScroll(page);
  await page.getByLabel(SAVE).check();
  await registerCall(page, shop);
  const kept = await readDocument(cardPath(shop));
  expect(kept?.point).toEqual(before?.point);
  expect(kept?.pointAt).toEqual(before?.pointAt);
  expect(kept?.pointBy).toBe(before?.pointBy);

  const moved = { lat: shop.plant.latitude + 0.004, lng: shop.plant.longitude + 0.004 };
  await openCall(page);
  await page.getByLabel('Celular').fill(PHONE_NUMBER);
  await button(page, 'Usar los datos de Z. Pin Movido').click();
  await expect(page.getByLabel('Dirección', { exact: true })).toHaveValue('Av. Ficha 3');
  await placePin(page, `${moved.lat.toFixed(6)}, ${moved.lng.toFixed(6)}`);
  await expect(
    page.getByText(`Coordenadas: ${Number(moved.lat.toFixed(6)).toFixed(4)}`),
  ).toBeVisible();
  await page.getByLabel(SAVE).check();
  await registerCall(page, shop);
  const after = await readDocument(cardPath(shop));
  expect(after?.point).toEqual({
    lat: expect.closeTo(moved.lat, 4),
    lng: expect.closeTo(moved.lng, 4),
  });
  expect(after?.pointBy).toBe(shop.founder.uid);
  expect(after?.consentAt).toEqual(before?.consentAt);
  expect(office.errors).toEqual([]);
});

test('with the box left unticked, a call writes no card', async ({ actors }, testInfo) => {
  const shop = await ownShop(testInfo);
  const office = await officeOf(actors, shop, LOOKS[1]!);
  const { page } = office;

  await openCall(page);
  await page.getByLabel('Nombre de quien llama').fill('Z. Sin Permiso');
  await page.getByLabel('Celular').fill(PHONE_NUMBER);
  await page.getByLabel('Dirección', { exact: true }).fill('Jr. No Guardar 1');
  await placePin(page, `${shop.plant.latitude}, ${shop.plant.longitude}`);
  await expect(page.getByLabel(SAVE)).not.toBeChecked();
  await registerCall(page, shop);

  expect(await readDocument(cardPath(shop))).toBeNull();
  expect(office.errors).toEqual([]);
});

/** A driver that arrived at the door of a phone order taken by the central through the screens. */
async function driverAtTheDoor(
  actors: Actors,
  shop: OwnDistributor,
  device: typeof PHONE | typeof DESKTOP,
  geolocation: 'granted' | 'denied' = 'granted',
): Promise<Actor> {
  await approveShiftOf(shop, 'uno');
  const central = await officeOf(actors, shop, { device: LOOKS[2]!.device, office: 'central' });
  await openCall(central.page);
  await central.page.getByLabel('Nombre de quien llama').fill('Z. En La Puerta');
  await central.page.getByLabel('Celular').fill(PHONE_NUMBER);
  await central.page.getByLabel('Dirección', { exact: true }).fill('Jr. Puerta 5');
  await placePin(central.page, `${shop.plant.latitude}, ${shop.plant.longitude}`);
  await registerCall(central.page, shop);

  const driver = await actors.open(device);
  watchConsole(driver);
  if (geolocation === 'granted') await driver.context.grantPermissions(['geolocation']);
  await signInAs(driver.page, shop.person('uno'), '/reparto');
  await expect(h1(driver.page, 'Tu reparto.')).toBeVisible();
  await pendingCards(driver.page)
    .first()
    .getByRole('button', { name: /^Aceptar/ })
    .click();
  await button(driver.page, 'Voy en camino').click();
  await button(driver.page, 'Llegué').click();
  await expect(carrying(driver.page, 'Llegaste')).toBeVisible();
  return driver;
}

const DOOR_LOOKS = [
  { look: 'phone, dark', device: { ...PHONE, colorScheme: 'dark' as const } },
  { look: 'desktop, light', device: { ...DESKTOP, colorScheme: 'light' as const } },
];

for (const { look, device } of DOOR_LOOKS) {
  test(`a doubtful reading asks before saving, a wide one is not saved (${look})`, async ({
    actors,
  }, testInfo) => {
    const shop = await ownShop(testInfo);
    await seedCard(shop, 'Z. En La Puerta');
    const driver = await driverAtTheDoor(actors, shop, device);
    const { page, context } = driver;
    const door = doorOf(shop);
    const stored = async () => (await readDocument(cardPath(shop)))?.point;
    const question = page.getByRole('group', {
      name: /La señal es imprecisa \(±60 m\).*¿Guardar igual\?/,
    });

    await context.setGeolocation({ ...door, accuracy: 101 });
    await button(page, DOOR_BUTTON).click();
    await expect(page.getByRole('alert')).toContainText('101');
    await expect(button(page, 'Guardar igual')).toHaveCount(0);
    expect(await stored()).toEqual(plantPoint(shop));

    await context.setGeolocation({ ...door, accuracy: 60 });
    await button(page, DOOR_BUTTON).click();
    await expect(question).toBeVisible();
    await expectNoSideScroll(page);
    await page.keyboard.press('Escape');
    await expect(question).toHaveCount(0);
    expect(await stored()).toEqual(plantPoint(shop));

    await button(page, DOOR_BUTTON).click();
    await expect(question).toBeVisible();
    await button(page, 'Guardar igual').click();
    await expect(page.getByText(SAVED)).toBeVisible();
    await expect.poll(stored).toEqual({ lat: door.latitude, lng: door.longitude });
    await expectNoSideScroll(page);
    expect(driver.errors).toEqual([]);
  });
}

test('a phone order of a number without a card offers neither the door nor the saved point', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  const driver = await driverAtTheDoor(actors, shop, DOOR_LOOKS[0]!.device);
  await expect(button(driver.page, /^Entregado/)).toBeVisible();
  await expect(driver.page.getByRole('link', { name: /^Cómo llegar/ })).toHaveCount(1);
  await expect(button(driver.page, DOOR_BUTTON)).toHaveCount(0);
  await expect(driver.page.getByRole('link', { name: new RegExp(SAVED_LINK) })).toHaveCount(0);
  expect(await readDocument(cardPath(shop))).toBeNull();
  expect(driver.errors).toEqual([]);
});

test('with the location refused by the browser, the door says so and saves nothing', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  await seedCard(shop, 'Z. En La Puerta');
  const driver = await driverAtTheDoor(actors, shop, DOOR_LOOKS[0]!.device, 'denied');
  await button(driver.page, DOOR_BUTTON).click();
  await expect(driver.page.getByRole('alert')).toContainText(/no dejó usar la ubicación/);
  expect((await readDocument(cardPath(shop)))?.point).toEqual(plantPoint(shop));
  await expect(button(driver.page, /^Entregado/)).toBeVisible();
  expect(driver.errors).toEqual([]);
});

// The book is of the office: a visitor and a customer never get to it, on either device.
for (const { look, device } of DOOR_LOOKS) {
  test(`a visitor and a customer do not see the book (${look})`, async ({ actors }, testInfo) => {
    const visitor = await actors.open(device);
    await visitor.page.goto('/central/pedidos');
    await expect(visitor.page).toHaveURL(/\/ingresar/);
    await expect(visitor.page.getByText('Libreta')).toHaveCount(0);

    const customer = await actors.open(device);
    await signInAs(customer.page, await createTestAccount(uniqueTag(testInfo)), '/inicio');
    await customer.page.goto('/central/pedidos');
    await expect(h1(customer.page, 'Esta parte no es para tu cuenta.')).toBeVisible();
    await expect(customer.page.getByText('Libreta')).toHaveCount(0);
    expect([visitor, customer].flatMap((person) => person.errors)).toEqual([]);
  });
}

// ux-reviewer, 2026-12-22: at 1366 and 1440 the editor kept its scroll from one card to the next
// (the name out of view), and "Guardar ficha" was below the map, which takes the wheel.
test('on a desktop each card opens at its top, with "Guardar ficha" always in view', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  await seedCard(shop, 'Z. Ficha Primera');
  await seedCard(shop, 'Z. Ficha Segunda', '900000092');
  const office = await officeOf(actors, shop, {
    device: { ...DESKTOP, viewport: { width: 1366, height: 768 }, colorScheme: 'light' as const },
    office: 'central',
  });
  const { page } = office;
  await button(page, 'Libreta').click();
  await button(page, 'Editar la ficha de Z. Ficha Primera').click();
  const save = button(page, 'Guardar ficha');
  await expect.poll(() => isInPlainView(save), { message: 'opened' }).toBe(true);
  await page.getByText('Punto de la puerta (opcional)').hover();
  await page.mouse.wheel(0, 600);
  await expect.poll(() => editorScroll(page)).toBeGreaterThan(0);
  await expect.poll(() => isInPlainView(save), { message: 'scrolled' }).toBe(true);

  await button(page, 'Editar la ficha de Z. Ficha Segunda').click();
  await expect(page.getByRole('heading', { level: 2, name: 'Z. Ficha Segunda' })).toBeInViewport();
  expect(await editorScroll(page)).toBe(0);
  expect(office.errors).toEqual([]);
});
