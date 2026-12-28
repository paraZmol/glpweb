// role-walker: walk of fase-4/avisos-bajos, the driver at the door on a short phone. What the
// walk found and is still open is `test.fail`. Each actor opens its own device: it runs once,
// under the desktop project. EVERYTHING IS INVENTED.
import { expect, type Locator, type Page, type TestInfo } from '@playwright/test';
import { backdateArrivalAsAdmin } from '../../support/emulator';
import { streetScene } from '../field/street';
import { type Actors, runOncePerActorDevices, test } from '../support/actors';
import { patchDocument, readDocument, writeDocument } from '../support/emulator-admin';
import { isInPlainView } from '../support/in-plain-view';
import { carrying, orderPath, pendingCards } from '../support/own-shop-orders';

test.skip(
  process.env.E2E_EMULATORS !== 'true' || process.env.E2E_ORDERS === 'closed',
  'Needs the seeded emulators with ordering open: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();

const SHORT_PHONE = { width: 360, height: 640 };
const HOUR_MS = 3_600_000;

/** Waits until a smooth scroll is over: the same place for half a second of frames. */
const scrollSettled = (page: Page) =>
  page.evaluate(async () => {
    let same = 0;
    let last = -1;
    while (same < 30) {
      await new Promise((done) => requestAnimationFrame(done));
      same = window.scrollY === last ? same + 1 : 0;
      last = window.scrollY;
    }
  });

/** The field is left (the bar pins back over the bottom) and the page goes back to its top. */
async function fromTheTop(page: Page, amount: Locator) {
  await amount.blur();
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(page.getByRole('button', { name: 'Ir al cobro' })).toBeInViewport();
}

/** A driver on a 360×640 phone at the door of an order, with the 30 s wait already over. */
type Door = { asPhoneOrder?: boolean; yapePlinPhone?: string; address?: string };

async function atTheDoor(actors: Actors, testInfo: TestInfo, door: Door = {}) {
  const { asPhoneOrder = false, yapePlinPhone, address } = door;
  const scene = await streetScene(actors, testInfo, { yapePlinPhone });
  const { shop, orderId, driver } = scene;
  if (asPhoneOrder) {
    // The order is sent from the app and marked as taken by phone, with a card for its number:
    // that is what shows "Estoy en la puerta".
    const contact = await readDocument(`distributors/${shop.id}/orderContacts/${orderId}`);
    const phone = contact?.customerPhone as string;
    const now = new Date();
    await patchDocument(orderPath(shop, orderId), { origin: 'phone' });
    await writeDocument(`distributors/${shop.id}/customers/${phone}`, {
      phone,
      name: 'Z. Puerta',
      addressLine: 'Av. Ficha 3',
      reference: null,
      point: { lat: shop.plant.latitude, lng: shop.plant.longitude },
      pointBy: shop.founder.uid,
      pointAt: new Date(now.getTime() - HOUR_MS),
      updatedBy: shop.founder.uid,
      updatedAt: now,
      consentBy: shop.founder.uid,
      consentAt: now,
      lastOrderAt: now,
    });
  }
  if (address) {
    const contact = await readDocument(`distributors/${shop.id}/orderContacts/${orderId}`);
    await patchDocument(`distributors/${shop.id}/orderContacts/${orderId}`, {
      address: { ...(contact?.address as object), line: address },
    });
  }
  const { page } = driver;
  await page.setViewportSize(SHORT_PHONE);
  await pendingCards(page)
    .first()
    .getByRole('button', { name: /^Aceptar/ })
    .tap();
  await page.getByRole('button', { name: 'Voy en camino' }).tap();
  await page.getByRole('button', { name: 'Llegué' }).tap();
  await expect(carrying(page, 'Llegaste')).toBeVisible();
  await backdateArrivalAsAdmin(shop.id, orderId);
  await expect(page.getByRole('button', { name: 'Ir al cobro' })).toBeVisible();
  return page;
}

// MEDIO, fixed 2026-12-28: "Ir al cobro" used to bring the top of "Cobro" under the header and
// leave the amount field and "No alcanza…" under the pinned bar of "Entregado". It now brings
// what is missing or wrong whole into view and the keyboard lands on it: the amount, once cash is
// chosen. With or without the notice of a missing Yape or Plin number.
for (const [name, yapePlinPhone] of [
  ['with a Yape number', '900000077'],
  ['without a Yape number', undefined],
] as const) {
  test(`360×640, ${name}: "Ir al cobro" with a short amount shows the field to correct`, async ({
    actors,
  }, testInfo) => {
    test.setTimeout(120_000);
    const page = await atTheDoor(actors, testInfo, { yapePlinPhone });
    await page.getByRole('radio', { name: 'Efectivo' }).tap();
    const amount = page.getByLabel('¿Con cuánto pagó?');
    await amount.fill('30');
    await fromTheTop(page, amount);
    await page.getByRole('button', { name: 'Ir al cobro' }).tap();
    await expect(amount).toBeFocused();
    await scrollSettled(page);
    expect(await isInPlainView(amount)).toBe(true);
    expect(await isInPlainView(page.getByText(/^No alcanza: faltan S\/\s20\.00\.$/))).toBe(true);
    // Pressed again from the top it lands in the same place.
    await fromTheTop(page, amount);
    await page.getByRole('button', { name: 'Ir al cobro' }).tap();
    await scrollSettled(page);
    expect(await isInPlainView(amount)).toBe(true);
  });
}

// The same walk, with nothing written yet: "Justo" and the field come whole, not cut by the bar.
test('360×640: "Ir al cobro" with no amount shows the shortcuts and the field whole', async ({
  actors,
}, testInfo) => {
  test.setTimeout(120_000);
  const page = await atTheDoor(actors, testInfo, { yapePlinPhone: '900000077' });
  await page.getByRole('radio', { name: 'Efectivo' }).tap();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.getByRole('button', { name: 'Ir al cobro' }).tap();
  const amount = page.getByLabel('¿Con cuánto pagó?');
  await expect(amount).toBeFocused();
  await scrollSettled(page);
  expect(await isInPlainView(page.getByRole('button', { name: 'Justo' }))).toBe(true);
  expect(await isInPlainView(amount)).toBe(true);
});

// Walked and fine: once the 30 s are over, the hint of a missing payment is a taller card than
// the countdown, and what the location is for is still read whole over it.
for (const [name, address] of [
  ['a short address', undefined],
  ['a long address', 'Jr. Los Inventados 1234, departamento 502, edificio azul de cinco pisos'],
] as const) {
  test(`360×640, ${name}: after the wait, what the door button is for stays whole`, async ({
    actors,
  }, testInfo) => {
    test.setTimeout(120_000);
    const page = await atTheDoor(actors, testInfo, {
      asPhoneOrder: true,
      yapePlinPhone: '900000077',
      address,
    });
    const door = page.getByRole('region', { name: 'Punto de la puerta' });
    const button = door.getByRole('button', { name: 'Estoy en la puerta: guardar este punto' });
    await expect.poll(() => isInPlainView(button)).toBe(true);
    await scrollSettled(page);
    await expect
      .poll(() => isInPlainView(door.getByText(/^Úsalo solo frente a la puerta/)))
      .toBe(true);
  });
}
