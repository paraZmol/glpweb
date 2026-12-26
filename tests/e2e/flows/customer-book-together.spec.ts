import { expect, type Page, type TestInfo } from '@playwright/test';
import { type Actor, type Actors, DESKTOP, runOncePerActorDevices, test } from '../support/actors';
import { placePin } from '../support/central-pin';
import {
  countDocuments,
  deleteDocument,
  readDocument,
  writeDocument,
} from '../support/emulator-admin';
import { comeBackUntil } from '../support/flow-helpers';
import { stubMapServices } from '../support/order-fixtures';
import type { OwnDistributor } from '../support/own-distributor';
import {
  approveShiftOf,
  boardRow,
  carrying,
  h1,
  ownShop,
  pendingCards,
  staffOf,
} from '../support/own-shop-orders';
import { signInAs } from '../support/sign-in';

test.skip(
  process.env.E2E_EMULATORS !== 'true' || process.env.E2E_ORDERS === 'closed',
  'Needs the seeded emulators with ordering open: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();
test.slow();

// PLAN 4.9 with several people at once on the same card of the book of customers.
// `customer-book.spec.ts` holds the one-at-a-time cycle (and the app order that leads to no card).
// EVERYTHING HERE IS INVENTED.

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const PHONE_NUMBER = '900000081';
const INFORMED = 'Ya le avisé a la persona que sus datos se anotan.';
const SAVE = 'Guardar en la libreta de clientes';
const DOOR_BUTTON = 'Estoy en la puerta: guardar este punto';
const SAVED_LINK = 'Cómo llegar al punto guardado';
const SAVED = /^Punto guardado\. .+ lo usará para sus próximas/;
// Too soon is a warning (a status), not an error: the point is there.
const JUST_SAVED = /se guardó hace unos segundos/;
const justSaved = (page: Page) => page.getByRole('status').filter({ hasText: JUST_SAVED });

const cardPath = (shop: OwnDistributor) => `distributors/${shop.id}/customers/${PHONE_NUMBER}`;
const ordersPath = (shop: OwnDistributor) => `distributors/${shop.id}/orders`;
/** A door about 250 m from the plant, where the pin of the phone orders goes. */
const doorOf = (shop: OwnDistributor, step = 1) => ({
  latitude: shop.plant.latitude + 0.002 * step,
  longitude: shop.plant.longitude + 0.001 * step,
});
const pointOf = (door: { latitude: number; longitude: number }) => ({
  lat: door.latitude,
  lng: door.longitude,
});

/** A card the office saved a while ago, with its point on the plant (or without one). */
async function seedCard(shop: OwnDistributor, name: string, withPoint = true): Promise<void> {
  const at = new Date(Date.now() - 120_000);
  const point = withPoint ? { lat: shop.plant.latitude, lng: shop.plant.longitude } : null;
  await writeDocument(cardPath(shop), {
    phone: PHONE_NUMBER,
    name,
    addressLine: 'Av. Ficha 3',
    reference: null,
    point,
    pointBy: point ? shop.founder.uid : null,
    pointAt: point ? at : null,
    updatedBy: shop.founder.uid,
    updatedAt: at,
    consentBy: shop.founder.uid,
    consentAt: at,
    lastOrderAt: at,
  });
}

async function centralOf(actors: Actors, shop: OwnDistributor, key = 'central'): Promise<Actor> {
  const central = await staffOf(actors, shop, key, '/central');
  await stubMapServices(central.page);
  await central.page.goto('/central/pedidos');
  return central;
}

async function driverAt(
  actors: Actors,
  shop: OwnDistributor,
  key: string,
  door: { latitude: number; longitude: number },
): Promise<Actor> {
  const driver = await staffOf(actors, shop, key, '/reparto');
  await driver.context.grantPermissions(['geolocation']);
  await driver.context.setGeolocation(door);
  await expect(h1(driver.page, 'Tu reparto.')).toBeVisible();
  // The empty board only shows once the SERVER answered the pending listener (online, the SDK
  // holds back an empty answer from a cache that never had that query), so its listener is up
  // and an order written after this point has to reach it live: the emulator can lose a write
  // committed while it is still setting a listener up (see `untilListening`).
  await expect(driver.page.getByText('No hay pedidos por tomar.')).toBeVisible();
  return driver;
}

/** The form of a call filled in and left open, the pin on the plant. */
async function fillCall(
  page: Page,
  shop: OwnDistributor,
  { name, save = false }: { name: string; save?: boolean },
): Promise<void> {
  await page.getByRole('button', { name: 'Pedido por teléfono', exact: true }).click();
  await page.getByLabel('Nombre de quien llama').fill(name);
  await page.getByLabel('Celular').fill(PHONE_NUMBER);
  await page.getByLabel('Dirección', { exact: true }).fill('Jr. Junto 12');
  await button(page, 'Agregar Balón 10 kg Marca Flujo, recarga').click();
  await placePin(page, `${shop.plant.latitude}, ${shop.plant.longitude}`);
  await page.getByLabel(INFORMED).check();
  if (save) await page.getByLabel(SAVE).check();
}

async function takeCall(
  page: Page,
  shop: OwnDistributor,
  options: { name: string; save?: boolean },
): Promise<void> {
  await fillCall(page, shop, options);
  await button(page, 'Registrar pedido').click();
  await expect(page.getByText(/^Registraste el pedido #/).last()).toBeVisible();
}

async function accept(driver: Page): Promise<void> {
  await pendingCards(driver)
    .first()
    .getByRole('button', { name: /^Aceptar/ })
    .click();
  await expect(carrying(driver, 'Por salir')).toBeVisible();
}

async function arrive(driver: Page): Promise<void> {
  await button(driver, 'Voy en camino').click();
  await button(driver, 'Llegué').click();
  await expect(carrying(driver, 'Llegaste')).toBeVisible();
}

async function openBook(page: Page): Promise<void> {
  await button(page, 'Libreta').click();
  await expect(page.getByRole('heading', { name: /^Libreta de clientes de / })).toBeVisible();
}

const editorCoordinates = (page: Page) => page.getByText(/^Coordenadas: /);
const errorsOf = (...people: Actor[]) => people.flatMap((person) => person.errors);

test('the point driver A saves at the door reaches the book, the next call and driver B', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  await approveShiftOf(shop, 'uno');
  await approveShiftOf(shop, 'dos');
  const door = doorOf(shop);
  const central = await centralOf(actors, shop);
  const one = await driverAt(actors, shop, 'uno', door);
  const two = await driverAt(actors, shop, 'dos', doorOf(shop, 3));

  await takeCall(central.page, shop, { name: 'Z. Junto Ciclo', save: true });
  // The call just saved the point: the door may move it 30 s later, so it is aged here.
  await seedCard(shop, 'Z. Junto Ciclo');
  await openBook(central.page);
  await button(central.page, 'Editar la ficha de Z. Junto Ciclo').click();
  await expect(editorCoordinates(central.page)).toContainText(shop.plant.latitude.toFixed(4));

  await accept(one.page);
  await arrive(one.page);
  await button(one.page, DOOR_BUTTON).click();
  await expect(one.page.getByText(SAVED)).toBeVisible();
  expect((await readDocument(cardPath(shop)))?.point).toEqual(pointOf(door));

  // The book is not live and says nothing about it: the point shows after coming back.
  await button(central.page, 'Cancelar').click();
  await comeBackUntil(central.page, async () => {
    await button(central.page, 'Editar la ficha de Z. Junto Ciclo').click();
    const shown = editorCoordinates(central.page);
    await expect(shown)
      .toContainText(door.latitude.toFixed(4), { timeout: 1_000 })
      .catch(async (error: unknown) => {
        await button(central.page, 'Cancelar').click();
        throw error;
      });
  });

  // A second call that does not use the card (pin on the plant): driver B gets both ways.
  await central.page.goto('/central/pedidos');
  await takeCall(central.page, shop, { name: 'Z. Junto Ciclo', save: true });
  expect((await readDocument(cardPath(shop)))?.point).toEqual(pointOf(door));
  await accept(two.page);
  const saved = two.page.getByRole('link', { name: new RegExp(SAVED_LINK) });
  // Rounded as the link writes it, to six decimals: -6.7680999… is written -6.768100, and four
  // decimals failed whenever the fifth rounded up (-7.431791 is not -7.4318…).
  const linkLatitude = door.latitude.toFixed(6).replace('.', '\\.');
  await expect(saved).toHaveAttribute('href', new RegExp(`${linkLatitude},`));

  // A third call: using the card brings the point of the door.
  await central.page.getByRole('button', { name: 'Pedido por teléfono', exact: true }).click();
  await central.page.getByLabel('Celular').fill(PHONE_NUMBER);
  await button(central.page, 'Usar los datos de Z. Junto Ciclo').click();
  await expect(editorCoordinates(central.page)).toContainText(door.latitude.toFixed(4));
  expect(errorsOf(central, one, two)).toEqual([]);
});

// BUG (flow-tester, 2026-12-22, HIGH): the editor saves the point it was opened with. A point a
// driver saved in the meantime counts as "moved by the office" and is put back (or erased).
for (const { title, withPoint } of [
  { title: 'had a point: the old one does not come back', withPoint: true },
  { title: 'had no point: the door is not erased', withPoint: false },
]) {
  test(`office edits only the reference while the driver saves the door, card that ${title}`, async ({
    actors,
  }, testInfo) => {
    const shop = await ownShop(testInfo);
    await approveShiftOf(shop, 'uno');
    await seedCard(shop, 'Z. Junto Edita', withPoint);
    const door = doorOf(shop);
    const central = await centralOf(actors, shop);
    const one = await driverAt(actors, shop, 'uno', door);
    await takeCall(central.page, shop, { name: 'Z. Junto Edita' });
    await openBook(central.page);
    await button(central.page, 'Editar la ficha de Z. Junto Edita').click();
    await central.page.getByLabel('Referencia (opcional)').fill('Segundo piso');

    await accept(one.page);
    await arrive(one.page);
    await button(one.page, DOOR_BUTTON).click();
    await expect(one.page.getByText(SAVED)).toBeVisible();

    await button(central.page, 'Guardar ficha').click();
    await expect(central.page.getByText('Ficha guardada.')).toBeVisible();
    const card = await readDocument(cardPath(shop));
    expect(card?.reference).toBe('Segundo piso');
    expect(card?.point).toEqual(pointOf(door));
  });
}

test('two centrals create the card of the same number at once: one whole card, no mix', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  const first = await centralOf(actors, shop);
  const second = await centralOf(actors, shop, 'central2');
  const people = [
    { actor: first, name: 'Z. Ficha Primera', reference: 'Puerta azul', key: 'central' },
    { actor: second, name: 'Z. Ficha Segunda', reference: 'Puerta roja', key: 'central2' },
  ];
  for (const { actor, name, reference } of people) {
    await openBook(actor.page);
    await actor.page.getByLabel('Buscar por celular').fill(PHONE_NUMBER);
    await button(actor.page, 'Crear ficha').click();
    await actor.page.getByLabel('Nombre', { exact: true }).fill(name);
    await actor.page.getByLabel('Referencia (opcional)').fill(reference);
    // Legal §3b: a card made in the book is only saved with the person's yes ticked.
    await actor.page.getByLabel('Guardar en la libreta de clientes').check();
  }
  await Promise.all(people.map(({ actor }) => button(actor.page, 'Guardar ficha').click()));
  for (const { actor } of people) {
    await expect(actor.page.getByText('Ficha guardada.')).toBeVisible();
  }
  const card = await readDocument(cardPath(shop));
  const winner = people.find(({ name }) => name === card?.name);
  expect(winner).toBeDefined();
  expect(card?.reference).toBe(winner?.reference);
  expect(card?.updatedBy).toBe(shop.person(winner?.key ?? '').uid);
  for (const { actor } of people) {
    await actor.page.getByLabel('Buscar por celular').fill('');
    await comeBackUntil(actor.page, () =>
      expect(button(actor.page, `Editar la ficha de ${winner?.name}`)).toBeVisible({
        timeout: 1_000,
      }),
    );
  }
  expect(errorsOf(first, second)).toEqual([]);
});

/** A central on the book and a driver at the door of a phone order of the card's number. */
async function atTheDoor(actors: Actors, testInfo: TestInfo) {
  const shop = await ownShop(testInfo);
  await approveShiftOf(shop, 'uno');
  await seedCard(shop, 'Z. Junto Puerta');
  const central = await centralOf(actors, shop);
  const one = await driverAt(actors, shop, 'uno', doorOf(shop));
  await takeCall(central.page, shop, { name: 'Z. Junto Puerta' });
  await accept(one.page);
  await arrive(one.page);
  await expect(button(one.page, DOOR_BUTTON)).toBeEnabled();
  return { shop, central, one };
}

async function askToDelete(page: Page): Promise<void> {
  await openBook(page);
  await button(page, 'Borrar la ficha de Z. Junto Puerta').click();
}

test('the central deletes the card while the driver is at the door: the tap does not bring it back', async ({
  actors,
}, testInfo) => {
  const { shop, central, one } = await atTheDoor(actors, testInfo);
  await askToDelete(central.page);
  await button(central.page, 'Borrar de la libreta').click();
  await expect(central.page.getByText('Ficha borrada.')).toBeVisible();

  await button(one.page, DOOR_BUTTON).click();
  await expect(
    one.page.getByText('Esta persona ya no está en la libreta: el punto no se guardó.'),
  ).toBeVisible();
  await expect(one.page.getByText(SAVED)).toHaveCount(0);
  await expect(button(one.page, /^Entregado/)).toBeVisible();
  expect(await readDocument(cardPath(shop))).toBeNull();
  expect(errorsOf(central, one)).toEqual([]);
});

// Legal §3b, 2026-12-23: the number was in the book, so nobody asked the person again.
test('a card deleted while the call is noted is not brought back by the order, which says so', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  await seedCard(shop, 'Z. Ficha Anotada');
  const central = await centralOf(actors, shop);
  await fillCall(central.page, shop, { name: 'Z. Ficha Anotada', save: true });
  await expect(
    central.page.getByText('Este número está en la libreta.', { exact: false }),
  ).toBeVisible();
  await deleteDocument(cardPath(shop));

  await button(central.page, 'Registrar pedido').click();

  // One notice, not two: the success and the card together, until «Entendido» (ux-reviewer).
  const notice = central.page.getByText(
    /^Registraste el pedido #\w+\. La ficha de este número se borró mientras anotabas: no se guardó\./,
  );
  await expect(notice).toBeVisible();
  await expect(central.page.getByText(/^Registraste el pedido #\w+\.$/)).toHaveCount(0);
  const understood = button(central.page, 'Entendido');
  // Measured once the notice has settled: 13 ms after it shows it is still growing in.
  await expect
    .poll(async () => Math.round(((await understood.boundingBox())?.height ?? 0) * 100) / 100)
    .toBeGreaterThanOrEqual(44);
  await understood.click();
  await expect(notice).toHaveCount(0);
  expect(await countDocuments(ordersPath(shop))).toBe(1);
  expect(await readDocument(cardPath(shop))).toBeNull();
});

test('delete and door tap at the same instant: the card stays deleted', async ({
  actors,
}, testInfo) => {
  const { shop, central, one } = await atTheDoor(actors, testInfo);
  await askToDelete(central.page);
  await Promise.all([
    button(central.page, 'Borrar de la libreta').click(),
    button(one.page, DOOR_BUTTON).click(),
  ]);
  await expect(central.page.getByText('Ficha borrada.')).toBeVisible();
  await expect(one.page.getByText(SAVED).or(one.page.getByRole('alert'))).toBeVisible();
  await expect.poll(() => readDocument(cardPath(shop))).toBeNull();
  await expect(button(one.page, /^Entregado/)).toBeVisible();
  expect(errorsOf(central, one)).toEqual([]);
});

test('the central cancels in the instant the driver saves the door: order cancelled, card whole', async ({
  actors,
}, testInfo) => {
  const { shop, central, one } = await atTheDoor(actors, testInfo);
  await boardRow(central.page, 'Z. Junto Puerta').click();
  // At the door there is nobody to pass the order to: only cancelling is left.
  await expect(button(central.page, 'Pasar a otra persona')).toHaveCount(0);
  await button(central.page, 'Cancelar pedido').click();
  await central.page.getByRole('radio').first().click();
  await button(central.page, 'Cancelar pedido').click();
  await expect(button(central.page, 'Conservar el pedido')).toBeVisible();
  await Promise.all([
    button(central.page, 'Cancelar pedido').click(),
    button(one.page, DOOR_BUTTON).click(),
  ]);
  await expect(central.page.getByText(/^Cancelaste #/)).toBeVisible();
  await expect(one.page.getByRole('button', { name: 'Volver a los pendientes' })).toBeVisible();
  const card = await readDocument(cardPath(shop));
  expect(card).toMatchObject({ name: 'Z. Junto Puerta', addressLine: 'Av. Ficha 3' });
  expect([
    { lat: shop.plant.latitude, lng: shop.plant.longitude },
    pointOf(doorOf(shop)),
  ]).toContainEqual(card?.point);
  expect(errorsOf(central, one)).toEqual([]);
});

test('the central confirms a reassignment as the driver saves at the door: the order stays', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  await approveShiftOf(shop, 'uno');
  await approveShiftOf(shop, 'dos');
  await seedCard(shop, 'Z. Junto Puerta');
  const central = await centralOf(actors, shop);
  const one = await driverAt(actors, shop, 'uno', doorOf(shop));
  await takeCall(central.page, shop, { name: 'Z. Junto Puerta' });
  await accept(one.page);
  // The panel is opened while the order can still change hands.
  await boardRow(central.page, 'Z. Junto Puerta').click();
  await button(central.page, 'Pasar a otra persona').click();
  await central.page
    .getByRole('radio', { name: new RegExp(shop.person('dos').displayName) })
    .click();
  await central.page.getByLabel('Por qué lo cambias').fill('Le queda más cerca');
  await arrive(one.page);
  const confirm = button(central.page, 'Pasar el pedido');
  await Promise.all([
    // The panel may be gone already: the board is live.
    confirm.click({ timeout: 3_000 }).catch(() => undefined),
    button(one.page, DOOR_BUTTON).click(),
  ]);
  await expect(one.page.getByText(SAVED)).toBeVisible();
  await expect(carrying(one.page, 'Llegaste')).toBeVisible();
  await expect(central.page.getByText('Pasaste el pedido a otra persona.')).toHaveCount(0);
  const orders = await countDocuments(ordersPath(shop));
  expect(orders).toBe(1);
  expect((await readDocument(cardPath(shop)))?.point).toEqual(pointOf(doorOf(shop)));
  expect(errorsOf(central, one)).toEqual([]);
});

/** Two drivers, each at the door of a phone order of the same number. */
async function twoAtTheDoor(actors: Actors, testInfo: TestInfo) {
  const shop = await ownShop(testInfo);
  await approveShiftOf(shop, 'uno');
  await approveShiftOf(shop, 'dos');
  await seedCard(shop, 'Z. Junto Dos');
  const central = await centralOf(actors, shop);
  const one = await driverAt(actors, shop, 'uno', doorOf(shop));
  const two = await driverAt(actors, shop, 'dos', doorOf(shop, 2));
  await takeCall(central.page, shop, { name: 'Z. Junto Dos' });
  await accept(one.page);
  await takeCall(central.page, shop, { name: 'Z. Junto Dos' });
  await accept(two.page);
  await arrive(one.page);
  await arrive(two.page);
  return { shop, central, one, two };
}

test('two drivers with orders of the same number save at once: one point wins, signed by its driver', async ({
  actors,
}, testInfo) => {
  const { shop, central, one, two } = await twoAtTheDoor(actors, testInfo);
  await Promise.all([button(one.page, DOOR_BUTTON).click(), button(two.page, DOOR_BUTTON).click()]);
  for (const driver of [one, two]) {
    const told = driver.page.getByRole('alert').or(justSaved(driver.page));
    await expect(driver.page.getByText(SAVED).or(told)).toBeVisible();
  }
  const winners =
    (await one.page.getByText(SAVED).count()) + (await two.page.getByText(SAVED).count());
  expect(winners).toBe(1);
  const loser = (await one.page.getByText(SAVED).count()) === 0 ? one : two;
  const card = await readDocument(cardPath(shop));
  const byOne = card?.pointBy === shop.person('uno').uid;
  expect(card?.point).toEqual(pointOf(doorOf(shop, byOne ? 1 : 2)));
  expect(loser).toBe(byOne ? two : one);
  expect(errorsOf(central, one, two)).toEqual([]);
});

test('the second driver, seconds later, is told it was just saved', async ({
  actors,
}, testInfo) => {
  const { shop, one, two } = await twoAtTheDoor(actors, testInfo);
  await button(one.page, DOOR_BUTTON).click();
  await expect(one.page.getByText(SAVED)).toBeVisible();
  await button(two.page, DOOR_BUTTON).click();
  await expect(justSaved(two.page)).toBeVisible();
  await expect(two.page.getByRole('alert')).toHaveCount(0);
  expect((await readDocument(cardPath(shop)))?.point).toEqual(pointOf(doorOf(shop)));
});

test('the wait told to the second driver does not name a time already past', async ({
  actors,
}, testInfo) => {
  // BUG (flow-tester, 2026-12-22, LOW): the time comes from the card as first read.
  const { one, two } = await twoAtTheDoor(actors, testInfo);
  await button(one.page, DOOR_BUTTON).click();
  await expect(one.page.getByText(SAVED)).toBeVisible();
  await button(two.page, DOOR_BUTTON).click();
  const alert = justSaved(two.page);
  await expect(alert).toBeVisible();
  const told = /desde las (\d{1,2}):(\d{2})/.exec(await alert.innerText());
  const now = new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: 'America/Lima',
  }).formatToParts(new Date());
  const part = (type: string) => Number(now.find((entry) => entry.type === type)?.value);
  const minutesOf = (hour: number, minute: number) => (hour % 12) * 60 + minute;
  const behind = told
    ? (minutesOf(part('hour'), part('minute')) -
        minutesOf(Number(told[1]), Number(told[2])) +
        720) %
      720
    : 0;
  // A time to wait for is now or later: nothing, at most, a few minutes ahead (720 - a few).
  expect(behind === 0 || behind > 700).toBe(true);
});

test('two drivers at the same instant: the one that loses is told it was just saved', async ({
  actors,
}, testInfo) => {
  // BUG (flow-tester, 2026-12-22, MEDIUM): the rules refuse the loser and it reads "no permission".
  const { one, two } = await twoAtTheDoor(actors, testInfo);
  // The race, made certain: driver two reads the card, and its write arrives after driver one's.
  let release = () => {};
  let hold = () => {};
  const released = new Promise<void>((resolve) => (release = resolve));
  const held = new Promise<void>((resolve) => (hold = resolve));
  await two.page.route(/documents:commit/, async (route) => {
    hold();
    await released;
    await route.continue();
  });
  await button(two.page, DOOR_BUTTON).click();
  await held;
  await button(one.page, DOOR_BUTTON).click();
  await expect(one.page.getByText(SAVED)).toBeVisible();
  release();
  const told = two.page.getByRole('alert').or(justSaved(two.page));
  await expect(told).toBeVisible();
  await expect(told).not.toContainText('No tienes permiso', {
    timeout: 2_000,
  });
});

test('a searched number is read again when the central comes back to the book', async ({
  actors,
}, testInfo) => {
  // BUG (flow-tester, 2026-12-22, LOW): `useCustomerCard` does not refresh on return.
  const shop = await ownShop(testInfo);
  await seedCard(shop, 'Z. Junto Antes');
  const central = await centralOf(actors, shop);
  await openBook(central.page);
  await central.page.getByLabel('Buscar por celular').fill(PHONE_NUMBER);
  await expect(button(central.page, 'Editar la ficha de Z. Junto Antes')).toBeVisible();
  await seedCard(shop, 'Z. Junto Ahora');
  await expect(async () => {
    await central.page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(button(central.page, 'Editar la ficha de Z. Junto Ahora')).toBeVisible({
      timeout: 1_000,
    });
  }).toPass({ timeout: 8_000, intervals: [1_200] });
});

test('two distributors with the same number never see each other: books, calls and doors', async ({
  actors,
}, testInfo) => {
  test.setTimeout(240_000);
  const a = await ownShop(testInfo);
  const b = await ownShop(testInfo);
  await approveShiftOf(b, 'uno');
  await seedCard(a, 'Z. Vecina De A');
  await seedCard(b, 'Z. Vecino De B');
  const centralA = await centralOf(actors, a);
  const centralB = await centralOf(actors, b);
  for (const [central, own, other] of [
    [centralA, 'Z. Vecina De A', 'Z. Vecino De B'],
    [centralB, 'Z. Vecino De B', 'Z. Vecina De A'],
  ] as const) {
    await openBook(central.page);
    await expect(button(central.page, `Editar la ficha de ${own}`)).toBeVisible();
    await central.page.getByLabel('Buscar por celular').fill(PHONE_NUMBER);
    await expect(button(central.page, `Editar la ficha de ${own}`)).toBeVisible();
    await expect(central.page.getByText(other)).toHaveCount(0);
    await central.page.goto('/central/pedidos');
    await central.page.getByRole('button', { name: 'Pedido por teléfono', exact: true }).click();
    await central.page.getByLabel('Celular').fill(PHONE_NUMBER);
    await expect(button(central.page, `Usar los datos de ${own}`)).toBeVisible();
    await expect(central.page.getByText(other)).toHaveCount(0);
  }

  const before = await readDocument(cardPath(a));
  const driverB = await driverAt(actors, b, 'uno', doorOf(b));
  // Away and back: a reload of the orders screen keeps the phone form open.
  await centralB.page.goto('/central');
  await centralB.page.goto('/central/pedidos');
  await takeCall(centralB.page, b, { name: 'Z. Vecino De B' });
  await accept(driverB.page);
  await arrive(driverB.page);
  await button(driverB.page, DOOR_BUTTON).click();
  await expect(driverB.page.getByText(SAVED)).toBeVisible();
  await expect(driverB.page.getByText('Z. Vecina De A')).toHaveCount(0);
  expect((await readDocument(cardPath(b)))?.point).toEqual(pointOf(doorOf(b)));
  expect(await readDocument(cardPath(a))).toEqual(before);

  // An owner of A by the URL of the book only ever opens its own.
  const ownerA = await actors.open(DESKTOP);
  await signInAs(ownerA.page, a.founder, '/central');
  await ownerA.page.goto('/central/pedidos');
  await openBook(ownerA.page);
  await expect(button(ownerA.page, 'Editar la ficha de Z. Vecina De A')).toBeVisible();
  await expect(ownerA.page.getByText('Z. Vecino De B')).toHaveCount(0);
  expect(errorsOf(centralA, centralB, driverB, ownerA)).toEqual([]);
});

/** A central with a call filled in (box ticked) and the owner about to switch it off. */
async function callAndSwitch(actors: Actors, testInfo: TestInfo) {
  const shop = await ownShop(testInfo);
  const central = await centralOf(actors, shop);
  await fillCall(central.page, shop, { name: 'Z. Junto Baja', save: true });
  const owner = await actors.open(DESKTOP);
  await signInAs(owner.page, shop.founder, '/central');
  await owner.page.goto('/central/personal');
  const name = shop.person('central').displayName;
  await owner.page.getByRole('button', { name: `Desactivar a ${name}`, exact: true }).click();
  return { shop, central, owner };
}

test('the central is switched off in the middle of a call with the box ticked: nothing is written', async ({
  actors,
}, testInfo) => {
  const { shop, central, owner } = await callAndSwitch(actors, testInfo);
  await button(owner.page, 'Sí, desactivar').click();
  await expect(central.page).toHaveURL(/\/inicio$/);
  await expect(
    central.page.getByText(`Ya no tienes acceso a ${shop.name}`, { exact: false }),
  ).toBeVisible();
  await expect(button(central.page, 'Registrar pedido')).toHaveCount(0);
  expect(await countDocuments(ordersPath(shop))).toBe(0);
  expect(await readDocument(cardPath(shop))).toBeNull();
  await central.page.goBack();
  await expect(central.page.getByLabel('Nombre de quien llama')).toHaveCount(0);
  expect(errorsOf(central, owner)).toEqual([]);
});

test('switched off in the instant it registers: the order and the card go together or not at all', async ({
  actors,
}, testInfo) => {
  const { shop, central, owner } = await callAndSwitch(actors, testInfo);
  await Promise.all([
    button(owner.page, 'Sí, desactivar').click(),
    button(central.page, 'Registrar pedido').click(),
  ]);
  await expect(central.page).toHaveURL(/\/inicio$/);
  const orders = await countDocuments(ordersPath(shop));
  const card = await readDocument(cardPath(shop));
  testInfo.annotations.push({ type: 'winner', description: orders ? 'the call' : 'the switch' });
  expect(orders).toBe(card === null ? 0 : 1);
  expect(errorsOf(central, owner)).toEqual([]);
});
