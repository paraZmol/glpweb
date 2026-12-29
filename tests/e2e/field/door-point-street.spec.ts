// Field conditions of "Estoy en la puerta: guardar este punto" (field-tester, PLAN 4.9): a bad
// GPS, a bad road and a hand in a hurry. The tests named after a defect were found on 2026-12-22
// and fixed the same day; they keep it from coming back.
import { expect, type Page, type TestInfo } from '@playwright/test';
import { backdateArrivalAsAdmin } from '../../support/emulator';
import { type Actors, runOncePerActorDevices, test } from '../support/actors';
import { patchDocument, readDocument, writeDocument } from '../support/emulator-admin';
import { isInPlainView } from '../support/in-plain-view';
import { carrying, orderPath, pendingCards } from '../support/own-shop-orders';
import { loseAnswerOfNextCommit, restoreSignal, slowThreeG, streetScene } from './street';

test.skip(
  process.env.E2E_EMULATORS !== 'true' || process.env.E2E_ORDERS === 'closed',
  'Needs the seeded emulators with ordering open: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();
test.slow();

const BUTTON = 'Estoy en la puerta: guardar este punto';
const LOCATING = /Buscando tu ubicación/;
const SAVED = /^Punto guardado\./;
const NOT_SAVED = 'Sin conexión: el punto no se guardó. Vuelve a intentar cuando regrese la señal.';
const HOUR_MS = 3_600_000;

type Gps = { gpsCalls: number; gpsAnswer: (lat: number, lng: number, accuracy: number) => void };

/**
 * A driver at the door ("Llegaste") of a phone order whose phone has a card with a good point.
 * The order is sent from the app and then marked as taken by phone, to skip the office screens.
 */
async function atTheDoor(
  actors: Actors,
  testInfo: TestInfo,
  screen?: { width: number; height: number },
  address?: { line: string; reference: string },
) {
  const scene = await streetScene(actors, testInfo);
  const { shop, orderId, driver } = scene;
  const contact = await readDocument(`distributors/${shop.id}/orderContacts/${orderId}`);
  const phone = contact?.customerPhone as string;
  const card = `distributors/${shop.id}/customers/${phone}`;
  const good = { lat: shop.plant.latitude, lng: shop.plant.longitude };
  const now = new Date();
  await patchDocument(orderPath(shop, orderId), { origin: 'phone' });
  if (address) {
    await patchDocument(`distributors/${shop.id}/orderContacts/${orderId}`, {
      address: { ...(contact?.address as object), ...address },
    });
  }
  await writeDocument(card, {
    phone,
    name: 'Z. Puerta',
    addressLine: 'Av. Ficha 3',
    reference: null,
    point: good,
    pointBy: shop.founder.uid,
    pointAt: new Date(now.getTime() - HOUR_MS),
    updatedBy: shop.founder.uid,
    updatedAt: now,
    consentBy: shop.founder.uid,
    consentAt: now,
    lastOrderAt: now,
  });
  const { page } = driver;
  if (screen) await page.setViewportSize(screen);
  await pendingCards(page)
    .first()
    .getByRole('button', { name: /^Aceptar/ })
    .click();
  await page.getByRole('button', { name: 'Voy en camino' }).click();
  await page.getByRole('button', { name: 'Llegué' }).click();
  await expect(carrying(page, 'Llegaste')).toBeVisible();
  const door = page.getByRole('region', { name: 'Punto de la puerta' });
  await expect(door.getByRole('button', { name: BUTTON })).toBeVisible();
  const storedPoint = async () => (await readDocument(card))?.point;
  return { ...scene, page, door, good, storedPoint };
}

/** A GPS that answers only when the test says so, and counts how often it was asked. */
async function manualGps(page: Page) {
  await page.evaluate(() => {
    const gps = window as unknown as Gps;
    gps.gpsCalls = 0;
    navigator.geolocation.getCurrentPosition = (found) => {
      gps.gpsCalls += 1;
      gps.gpsAnswer = (latitude, longitude, accuracy) =>
        found({ coords: { latitude, longitude, accuracy }, timestamp: Date.now() } as never);
    };
  });
}
const answerGps = (page: Page, point: { lat: number; lng: number }, accuracy = 10) =>
  page.evaluate(
    ({ lat, lng, accuracy: metres }) => (window as unknown as Gps).gpsAnswer(lat, lng, metres),
    { ...point, accuracy },
  );
const nearby = (point: { lat: number; lng: number }) => ({
  lat: point.lat + 0.001,
  lng: point.lng,
});

test('a GPS that is refused, off or too slow says what to do and the delivery goes on', async ({
  actors,
}, testInfo) => {
  const { page, door, good, storedPoint } = await atTheDoor(actors, testInfo);
  // The codes of GeolocationPositionError: refused, no position, too slow.
  const cases = [
    [1, /no dejó usar la ubicación.*ajustes/],
    [2, /No hay señal de GPS aquí/],
    [3, /tardó demasiado en llegar/],
  ] as const;
  for (const [code, message] of cases) {
    await page.evaluate((failure) => {
      navigator.geolocation.getCurrentPosition = (_, fail) => fail?.({ code: failure } as never);
    }, code);
    await door.getByRole('button', { name: BUTTON }).click();
    await expect(door.getByRole('alert')).toContainText(message);
  }
  expect(await storedPoint()).toEqual(good);
  await expect(page.getByRole('button', { name: /^Entregado/ })).toBeVisible();
});

test('a double tap on a slow GPS asks once and saves once', async ({ actors }, testInfo) => {
  const { page, door, good, storedPoint } = await atTheDoor(actors, testInfo);
  await manualGps(page);
  await door.getByRole('button', { name: BUTTON }).dblclick();
  // Said in words next to the ring, not with the ring alone (ux-reviewer, 2026-12-22).
  await expect(door.getByText(LOCATING)).toBeVisible();
  await door.getByRole('button', { name: LOCATING }).click({ force: true });
  expect(await page.evaluate(() => (window as unknown as Gps).gpsCalls)).toBe(1);
  await answerGps(page, nearby(good));
  await expect(door.getByText(SAVED)).toBeVisible();
  expect(await storedPoint()).toEqual(nearby(good));
});

test('without signal the button is off, and a signal lost before the write saves nothing', async ({
  actors,
}, testInfo) => {
  const { driver, page, door, good, storedPoint } = await atTheDoor(actors, testInfo);
  await manualGps(page);
  await driver.context.setOffline(true);
  await expect(door.getByRole('button', { name: BUTTON })).toBeDisabled();
  await expect(door.getByText('Sin conexión: no se puede guardar ahora.')).toBeVisible();
  await driver.context.setOffline(false);
  await door.getByRole('button', { name: BUTTON }).click();
  await driver.context.setOffline(true);
  await answerGps(page, nearby(good));
  await expect(door.getByRole('alert')).toContainText(NOT_SAVED, { timeout: 60_000 });
  expect(await storedPoint()).toEqual(good);
  await driver.context.setOffline(false);
  await expect(door.getByRole('button', { name: BUTTON })).toBeEnabled();
});

test('on slow 3G the button keeps working until the point is saved', async ({
  actors,
}, testInfo) => {
  const { driver, page, door, good, storedPoint } = await atTheDoor(actors, testInfo);
  await manualGps(page);
  const network = await slowThreeG(driver.context, page);
  await door.getByRole('button', { name: BUTTON }).click();
  await answerGps(page, nearby(good));
  await expect(door.getByRole('button', { name: LOCATING })).toBeVisible();
  await expect(door.getByText(SAVED)).toBeVisible({ timeout: 60_000 });
  await network.off();
  expect(await storedPoint()).toEqual(nearby(good));
});

test('"Entregado" while the GPS still searches delivers and leaves the point alone', async ({
  actors,
}, testInfo) => {
  const { shop, orderId, driver, page, door, good, storedPoint } = await atTheDoor(
    actors,
    testInfo,
  );
  await backdateArrivalAsAdmin(shop.id, orderId);
  await manualGps(page);
  await page.getByRole('radio', { name: 'Efectivo' }).click();
  await page.getByRole('button', { name: 'Justo' }).click();
  await door.getByRole('button', { name: BUTTON }).click();
  await page.getByRole('button', { name: /^Entregado/ }).click();
  await expect(page.getByText('No hay pedidos por tomar.')).toBeVisible();
  // One notice in sight: the receipt, with what became of the point under it (not one over another).
  const notice = page.locator('[data-sonner-toast][data-visible="true"]');
  await expect(notice).toContainText('Entregado. Cobraste');
  await expect(notice).toContainText('El punto de la puerta no se guardó');
  // The reading arrives when the driver already left: the order is closed, nothing is written.
  await answerGps(page, { lat: good.lat + 0.018, lng: good.lng });
  expect((await readDocument(orderPath(shop, orderId)))?.status).toBe('delivered');
  expect(await storedPoint()).toEqual(good);
  expect(driver.errors).toEqual([]);
});

// ux-reviewer, 2026-12-22: at 390 x 844 the bar of "Entregado" covered the door and its question.
test('at the door the button is seen whole without scrolling, and so is the doubtful question', async ({
  actors,
}, testInfo) => {
  const { page, door, good } = await atTheDoor(actors, testInfo);
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect.poll(() => isInPlainView(door.getByRole('button', { name: BUTTON }))).toBe(true);
  await manualGps(page);
  await door.getByRole('button', { name: BUTTON }).click();
  await answerGps(page, nearby(good), 65);
  for (const answer of ['Volver a intentar', 'Guardar igual']) {
    const control = door.getByRole('button', { name: answer });
    await expect.poll(() => isInPlainView(control), { message: answer }).toBe(true);
  }
});

// ux-reviewer, 2026-12-22: at 360 x 640 the page stayed where "Aceptar" was, low in the list,
// and at the door the button was under the bar of "Entregado". Each step starts from the order.
test('on a small phone each step shows the order from its top, and the door button whole', async ({
  actors,
}, testInfo) => {
  const { page, door } = await atTheDoor(actors, testInfo, { width: 360, height: 640 });
  const order = page.getByRole('region', { name: 'Pedido en curso' });
  const top = () => order.evaluate((panel) => Math.round(panel.getBoundingClientRect().top));
  // 5.25 rem from the edge: its step, which takes the focus, clears the toasts of the step, and
  // the line of "Actualizar" above it shows whole.
  await expect.poll(top, { message: 'the order starts at the top' }).toBe(84);
  await expect.poll(() => isInPlainView(door.getByRole('button', { name: BUTTON }))).toBe(true);
});

// ux-reviewer, 2026-12-26: with the order 5.25 rem from the top, a long address and its reference
// must still leave the door button and what the location is for in view over "Entregado".
test('on a small phone a long address still shows the door button and what it is for', async ({
  actors,
}, testInfo) => {
  const { page, door } = await atTheDoor(
    actors,
    testInfo,
    { width: 360, height: 640 },
    {
      line: 'Jr. Los Inventados 1234, departamento 502, edificio azul de cinco pisos',
      reference: 'Frente al parque, al lado de la bodega con la puerta verde',
    },
  );
  // Fixed 2026-12-28: at the door its button and what it is for come before the address.
  await expect.poll(() => isInPlainView(door.getByRole('button', { name: BUTTON }))).toBe(true);
  await expect
    .poll(() => isInPlainView(door.getByText(/^Úsalo solo frente a la puerta/)))
    .toBe(true);
  // And where it arrived: one line of the address, over the button.
  const echo = page.locator('p[aria-hidden="true"]', { hasText: 'Jr. Los Inventados' });
  await expect.poll(() => isInPlainView(echo)).toBe(true);
});

test('a reading 500 m wide and 2 km away must not replace a good point unasked', async ({
  actors,
}, testInfo) => {
  const { page, door, good, storedPoint } = await atTheDoor(actors, testInfo);
  await manualGps(page);
  await door.getByRole('button', { name: BUTTON }).click();
  await answerGps(page, { lat: good.lat + 0.018, lng: good.lng }, 500);
  await expect(door.getByRole('button', { name: LOCATING })).toHaveCount(0);
  expect(await storedPoint()).toEqual(good);
});

test('a saved point whose answer got lost must not be reported as not saved', async ({
  actors,
}, testInfo) => {
  const { driver, page, door, good, storedPoint } = await atTheDoor(actors, testInfo);
  await manualGps(page);
  await door.getByRole('button', { name: BUTTON }).click();
  await loseAnswerOfNextCommit(driver.context);
  await answerGps(page, nearby(good));
  await expect(door.getByRole('alert')).toBeVisible({ timeout: 60_000 });
  await restoreSignal(driver.context);
  await expect.poll(storedPoint).toEqual(nearby(good));
  await expect(door.getByText(NOT_SAVED)).toHaveCount(0, { timeout: 5_000 });
});

test('the button that counts down must have an accessible name', async ({ actors }, testInfo) => {
  const { page, door, good } = await atTheDoor(actors, testInfo);
  await manualGps(page);
  await door.getByRole('button', { name: BUTTON }).click();
  await answerGps(page, nearby(good));
  await expect(door.getByRole('timer')).toBeVisible();
  await expect(door.getByRole('button')).toHaveAccessibleName(/Disponible en/, { timeout: 2_000 });
});
