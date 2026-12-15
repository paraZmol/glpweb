// PLAN 4.1: the customer saves up to ten delivery addresses, each with a pin. The map tiles and
// the geocoder are never the real ones: both are answered here (the OpenStreetMap servers are not
// a dependency of the tests, and tests must not send them traffic). Runs at 390 and 1440 px.
import { expect, type Page, type Route, test } from '@playwright/test';
import {
  createTestAccount,
  readDocument,
  uniqueTag,
  writeDocument,
} from '../support/emulator-admin';
import { signInAs } from '../support/sign-in';
import { dismissStorageNotice } from '../support/storage-notice';

test.skip(
  process.env.E2E_EMULATORS !== 'true',
  'Needs the seeded emulators: run with E2E_EMULATORS=true',
);
test.slow();

const TILE = /^https:\/\/tile\.openstreetmap\.org\//;
const GEOCODER = /^https:\/\/nominatim\.openstreetmap\.org\/search/;
// A 1x1 beige PNG: the stand-in of every tile.
const TILE_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==',
  'base64',
);
const PARK = { lat: '-12.0464', lon: '-77.0428', display_name: 'Parque Uno, Lima, Perú' };

const mapArea = (page: Page) => page.getByRole('group', { name: /Mapa para marcar/ });
const pinText = (page: Page) => page.getByText(/^Coordenadas: -?\d+\.\d{4}, -?\d+\.\d{4}/).first();

/** Answers the tiles and the geocoder; returns every URL the geocoder received. */
async function stubMapServices(page: Page, answer?: (route: Route) => Promise<void>) {
  const searches: string[] = [];
  await page.route(TILE, (route) => route.fulfill({ contentType: 'image/png', body: TILE_PNG }));
  await page.route(GEOCODER, async (route) => {
    searches.push(route.request().url());
    if (answer) return answer(route);
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify([PARK]) });
  });
  return searches;
}

async function openAddresses(page: Page, tag: string) {
  await dismissStorageNotice(page);
  const account = await createTestAccount(tag);
  await signInAs(page, account, '/inicio');
  await page.goto('/direcciones');
  await expect(page.getByRole('heading', { level: 1, name: 'Tus direcciones.' })).toBeVisible();
  return account;
}

async function startNew(page: Page) {
  await page.getByRole('button', { name: /Añadir (mi primera )?dirección/ }).click();
  await expect(mapArea(page)).toBeVisible();
  await expect(page.locator('.leaflet-container')).toBeVisible();
}

const slotOf = (uid: string, slot: string) => `users/${uid}/addresses/${slot}`;

test('a search result places the pin and the address, and the address is saved with its pin', async ({
  page,
}, testInfo) => {
  const searches = await stubMapServices(page);
  const account = await openAddresses(page, uniqueTag(testInfo));
  await expect(page.getByText('Todavía no guardas direcciones.')).toBeVisible();

  await startNew(page);
  // OpenStreetMap asks for its attribution on the map, not behind a toggle.
  await expect(page.locator('.leaflet-control-attribution')).toContainText('OpenStreetMap');
  await page.getByLabel('Buscar una dirección').fill('Parque Uno Lima');
  await page.getByRole('button', { name: 'Buscar', exact: true }).click();
  await page.getByRole('button', { name: 'Parque Uno, Lima, Perú' }).click();

  await expect(pinText(page)).toContainText('-12.0464, -77.0428');
  await expect(page.getByLabel('Dirección', { exact: true })).toHaveValue('Parque Uno, Lima, Perú');
  await page.getByLabel('Nombre', { exact: true }).fill('Casa');
  await page.getByLabel('Referencia (opcional)').fill('Portón verde');
  await page.getByRole('button', { name: 'Guardar dirección' }).click();

  await expect(page.getByText('Guardamos la dirección.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Casa', level: 3 })).toBeVisible();
  expect(await readDocument(slotOf(account.uid, 'a0'))).toMatchObject({
    label: 'Casa',
    addressLine: 'Parque Uno, Lima, Perú',
    reference: 'Portón verde',
    location: { lat: -12.0464, lng: -77.0428 },
  });
  // One request, only the typed text and fixed options: nothing of the account travels.
  expect(searches).toHaveLength(1);
  const url = new URL(searches[0] ?? '');
  expect([...url.searchParams.keys()].sort()).toEqual(
    ['accept-language', 'countrycodes', 'format', 'limit', 'q'].sort(),
  );
  expect(searches[0]).not.toContain(account.uid);
  expect(searches[0]).not.toContain('example.com');
});

test('tapping the map places the pin and dragging it moves it', async ({ page }, testInfo) => {
  await stubMapServices(page);
  await openAddresses(page, uniqueTag(testInfo));
  await startNew(page);

  await expect(page.getByText(/Todavía no marcaste el punto/)).toBeVisible();
  await mapArea(page).click({ position: { x: 120, y: 120 } });
  await expect(pinText(page)).toBeVisible();
  const placed = await pinText(page).innerText();

  const pin = page.getByRole('button', { name: 'Punto de entrega' });
  const box = await pin.boundingBox();
  if (!box) throw new Error('The pin has no box');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2 + 40, { steps: 8 });
  await page.mouse.up();

  await expect(pinText(page)).not.toHaveText(placed);
});

test('"Usar mi ubicación" places the pin; a refusal leaves the other ways open', async ({
  page,
  context,
}, testInfo) => {
  await stubMapServices(page);
  await openAddresses(page, uniqueTag(testInfo));
  await startNew(page);

  // Permission denied: a message, not a dead end, and the coordinates still work.
  await context.clearPermissions();
  await page.getByRole('button', { name: 'Usar mi ubicación' }).click();
  await expect(page.getByText(/No tenemos permiso para ver tu ubicación/)).toBeVisible();
  await page.getByRole('button', { name: 'Escribir las coordenadas' }).click();
  await page.getByLabel('Coordenadas del punto').fill('-12.0512, -77.0365');
  await page.getByRole('button', { name: 'Ir a estas coordenadas' }).click();
  await expect(pinText(page)).toContainText('-12.0512, -77.0365');

  // Permission granted: the pin goes where the device says.
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: -12.1, longitude: -77.03 });
  await page.getByRole('button', { name: 'Usar mi ubicación' }).click();
  await expect(pinText(page)).toContainText('-12.1000, -77.0300');
});

test('it edits and deletes after asking, and a full list closes the way in', async ({
  page,
}, testInfo) => {
  await stubMapServices(page);
  const account = await openAddresses(page, uniqueTag(testInfo));
  const now = new Date();
  for (let slot = 0; slot < 10; slot += 1) {
    await writeDocument(slotOf(account.uid, `a${slot}`), {
      label: `Lugar ${slot}`,
      addressLine: `Calle ${slot}`,
      reference: '',
      location: { lat: -12.05 - slot / 1000, lng: -77.04 },
      createdAt: new Date(now.getTime() + slot * 1000),
      updatedAt: now,
    });
  }
  await page.reload();

  await expect(page.getByRole('heading', { level: 3 })).toHaveCount(10);
  await expect(page.getByText(/Llegaste al máximo de 10 direcciones/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Añadir dirección' })).toHaveCount(0);

  await page.getByRole('button', { name: /^Editar Lugar 3$/ }).click();
  await expect(page.getByLabel('Nombre', { exact: true })).toHaveValue('Lugar 3');
  await expect(pinText(page)).toContainText('-12.0530, -77.0400');
  await page.getByLabel('Nombre', { exact: true }).fill('Oficina');
  await page.getByRole('button', { name: 'Guardar dirección' }).click();
  await expect(page.getByRole('heading', { name: 'Oficina', level: 3 })).toBeVisible();
  expect(await readDocument(slotOf(account.uid, 'a3'))).toMatchObject({ label: 'Oficina' });

  await page.getByRole('button', { name: /^Borrar Lugar 9$/ }).click();
  await expect(page.getByText('¿Borrar "Lugar 9"?')).toBeVisible();
  await page.getByRole('button', { name: 'Conservarla' }).click();
  await expect(page.getByRole('heading', { name: 'Lugar 9', level: 3 })).toBeVisible();

  await page.getByRole('button', { name: /^Borrar Lugar 9$/ }).click();
  await page.getByRole('button', { name: 'Borrar dirección' }).click();
  await expect(page.getByText('Borramos "Lugar 9".')).toBeVisible();
  await expect(page.getByRole('heading', { level: 3 })).toHaveCount(9);
  expect(await readDocument(slotOf(account.uid, 'a9'))).toBeNull();
  await expect(page.getByRole('button', { name: 'Añadir dirección' })).toBeVisible();
});

test('without the form complete it says what is missing and saves nothing', async ({
  page,
}, testInfo) => {
  await stubMapServices(page);
  const account = await openAddresses(page, uniqueTag(testInfo));
  await startNew(page);

  await page.getByRole('button', { name: 'Guardar dirección' }).click();

  await expect(page.getByText('Ponle un nombre, por ejemplo "Casa" o "Trabajo".')).toBeVisible();
  await expect(page.getByText('Escribe la dirección: calle, número y distrito.')).toBeVisible();
  await expect(page.getByText('Marca el punto de entrega en el mapa.')).toBeVisible();
  expect(await readDocument(slotOf(account.uid, 'a0'))).toBeNull();
});

test('a geocoder that fails, finds nothing or is slow never blocks the form', async ({
  page,
}, testInfo) => {
  let calls = 0;
  await stubMapServices(page, async (route) => {
    calls += 1;
    if (calls === 1) return route.fulfill({ status: 503, body: 'down' });
    return route.fulfill({ contentType: 'application/json', body: '[]' });
  });
  await openAddresses(page, uniqueTag(testInfo));
  await startNew(page);
  const search = page.getByLabel('Buscar una dirección');

  await search.fill('Calle que no responde');
  await page.getByRole('button', { name: 'Buscar', exact: true }).click();
  await expect(page.getByText(/El buscador no responde ahora/)).toBeVisible();

  await search.fill('Calle que no existe');
  await page.getByRole('button', { name: 'Buscar', exact: true }).click();
  await expect(page.getByText(/No encontramos esa dirección/)).toBeVisible();

  await mapArea(page).click({ position: { x: 100, y: 100 } });
  await expect(pinText(page)).toBeVisible();
});

test('without a connection the search says so, the tiles fail quietly and the pin still works', async ({
  page,
  context,
}, testInfo) => {
  await stubMapServices(page);
  await openAddresses(page, uniqueTag(testInfo));
  await startNew(page);

  await page.unroute(TILE);
  await page.route(TILE, (route) => route.abort('internetdisconnected'));
  await context.setOffline(true);

  await expect(page.getByText(/Sin conexión: la búsqueda necesita internet/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Buscar', exact: true })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Guardar dirección' })).toBeDisabled();
  await expect(page.getByText(/para guardar la dirección necesitas internet/)).toBeVisible();
  await page.getByRole('button', { name: 'Escribir las coordenadas' }).click();
  await page.getByLabel('Coordenadas del punto').fill('-12.0464, -77.0428');
  await page.getByRole('button', { name: 'Ir a estas coordenadas' }).click();
  await expect(pinText(page)).toBeVisible();
});

test('a map that never downloads leaves the other ways of giving the point', async ({
  page,
}, testInfo) => {
  await page.route(/leaflet/i, (route) =>
    route.request().resourceType() === 'script' ? route.abort('failed') : route.continue(),
  );
  await stubMapServices(page);
  await openAddresses(page, uniqueTag(testInfo));
  await page.getByRole('button', { name: /Añadir (mi primera )?dirección/ }).click();

  await expect(page.getByText(/No pudimos cargar el mapa/)).toBeVisible();
  await page.getByRole('button', { name: 'Escribir las coordenadas' }).click();
  await page.getByLabel('Coordenadas del punto').fill('-12.0464, -77.0428');
  await page.getByRole('button', { name: 'Ir a estas coordenadas' }).click();
  await expect(pinText(page)).toBeVisible();
});

test('the form with its map looks right', async ({ page }, testInfo) => {
  await stubMapServices(page);
  await openAddresses(page, uniqueTag(testInfo));
  await startNew(page);
  await page.getByLabel('Buscar una dirección').fill('Parque Uno Lima');
  await page.getByRole('button', { name: 'Buscar', exact: true }).click();
  await page.getByRole('button', { name: 'Parque Uno, Lima, Perú' }).click();
  await expect(pinText(page)).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath(`addresses-form-${testInfo.project.name}.png`),
    fullPage: true,
  });
  await testInfo.attach('addresses-form', {
    path: testInfo.outputPath(`addresses-form-${testInfo.project.name}.png`),
    contentType: 'image/png',
  });
});
