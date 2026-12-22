import { expect, type Page, test } from '@playwright/test';
import { SEED_CUSTOMER_LOCATION, SEED_DISTRIBUTORS } from '../seed/data';
import {
  ADDRESS_FIELD,
  CONFIRM_POINT,
  chooseHomePoint,
  OPEN_MAP,
  openHomeCoordinates,
  openHomeMap,
  PARK_LABEL,
  searchHomeAddress,
} from './support/home-point';
import { isInPlainView } from './support/in-plain-view';
import { dismissStorageNotice } from './support/storage-notice';

test.skip(
  process.env.E2E_EMULATORS !== 'true',
  'Needs the seeded emulators: run with E2E_EMULATORS=true',
);

/** Far from every seeded plant (and from the ones other tests found). */
const NOBODY_DELIVERS_HERE = { latitude: -15.5, longitude: -70.1 };
const { a, b, c, d } = SEED_DISTRIBUTORS;

test.beforeEach(async ({ page }) => {
  await dismissStorageNotice(page);
});

// PLAN 2.6: who covers my point, nearest first, and the way to each page.
test('lists the distributors that cover the device location, nearest first', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({
    latitude: SEED_CUSTOMER_LOCATION.lat,
    longitude: SEED_CUSTOMER_LOCATION.lng,
  });
  await page.goto('/');

  await page.getByRole('button', { name: 'Usar mi ubicación' }).click();

  await expect(page.getByRole('heading', { name: 'Llegan a tu punto' })).toBeVisible();
  const cards = page.getByRole('article');
  await expect(cards).toHaveCount(2);
  await expect(cards.nth(0)).toContainText(a.name);
  await expect(cards.nth(0)).toContainText('a 1,1 km de tu punto');
  // PLAN §11 (2026-10-15): the "desde" price names the weight of that refill.
  await expect(cards.nth(0)).toContainText('Recarga 5 kg desde');
  await expect(cards.nth(0)).toContainText('S/ 38.00');
  await expect(cards.nth(1)).toContainText(b.name);
  // Outside their radius, suspended or with the trial over: they do not show.
  await expect(page.getByText(c.name)).toHaveCount(0);
  await expect(page.getByText(d.name)).toHaveCount(0);

  await page.getByRole('link', { name: `Ver distribuidora ${b.name}` }).click();
  await expect(page).toHaveURL(new RegExp(`/d/${b.slug}$`));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(b.name);
});

test('remembers the location on the device for the next visit', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({
    latitude: SEED_CUSTOMER_LOCATION.lat,
    longitude: SEED_CUSTOMER_LOCATION.lng,
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Usar mi ubicación' }).click();
  await expect(page.getByRole('article')).toHaveCount(2);

  await page.reload();

  await expect(page.getByRole('article')).toHaveCount(2);
  await expect(page.getByRole('region', { name: 'Dónde entregar' })).toContainText(
    'Tu ubicación actual',
  );
});

test('says that nobody delivers to a point outside every coverage', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation(NOBODY_DELIVERS_HERE);
  await page.goto('/');

  await page.getByRole('button', { name: 'Usar mi ubicación' }).click();

  await expect(
    page.getByRole('heading', { name: 'Todavía no hay distribuidoras en tu zona.' }),
  ).toBeVisible();
  await expect(page.getByRole('article')).toHaveCount(0);
  await expect(page.getByRole('link', { name: /Avisarle por WhatsApp/ })).toHaveAttribute(
    'href',
    /^https:\/\/wa\.me\/\?text=/,
  );
});

const GEOCODER = /^https:\/\/nominatim\.openstreetmap\.org\/search/;
const where = (page: Page) => page.getByRole('region', { name: 'Dónde entregar' });

// The permission is asked only after the tap, and refusing it leads to the address box.
test('with the location permission denied, the address box takes over', async ({ page }) => {
  await page.goto('/');

  await page.getByRole('button', { name: 'Usar mi ubicación' }).click();

  await expect(page.getByText(/No tenemos permiso para ver tu ubicación/)).toContainText(
    'Escribe tu dirección en el buscador',
  );
  await expect(page.getByLabel(ADDRESS_FIELD)).toBeFocused();
  await expect(page.getByRole('button', { name: 'Tengo las coordenadas' })).toHaveCount(0);
});

test('the typed coordinates are the last way, inside the map', async ({ page }) => {
  await page.goto('/');
  await chooseHomePoint(page, `${SEED_CUSTOMER_LOCATION.lat}, ${SEED_CUSTOMER_LOCATION.lng}`);

  await expect(page.getByRole('article')).toHaveCount(2);
  await expect(where(page)).toContainText('Punto marcado en el mapa');
});

test('refuses text that holds no coordinates, and says how they look', async ({ page }) => {
  await page.goto('/');
  await openHomeCoordinates(page);

  await page.getByLabel('Coordenadas del punto').fill('Jr. Los Cedros 245');
  await page.getByRole('button', { name: 'Ir a estas coordenadas' }).click();

  await expect(page.getByText(/No reconocimos esas coordenadas/)).toBeVisible();
  await expect(page.getByRole('article')).toHaveCount(0);
});

// PLAN 4.8: whoever cannot use the GPS nor type coordinates writes the address.
test('a tapped result is the point at once, named by its address, also on the next visit', async ({
  page,
}) => {
  await page.goto('/');
  const searches: string[] = [];
  page.on('request', (request) => {
    if (GEOCODER.test(request.url())) searches.push(request.url());
  });

  await searchHomeAddress(page, 'Parque Uno, Lima');
  await expect(page.getByRole('heading', { name: /^1 resultado/ })).toBeFocused();
  await page.getByRole('button', { name: PARK_LABEL }).click();

  // The list comes into view by itself (ux-reviewer, 2026-12-22: at 1440 it stayed at the edge).
  await expect(page.getByRole('heading', { name: 'Llegan a tu punto' })).toBeInViewport({
    ratio: 1,
  });
  await expect(page.getByRole('article').first()).toContainText(a.name);
  await expect(where(page)).toContainText(PARK_LABEL);
  await expect(page.getByRole('group', { name: /Mapa para marcar/ })).toHaveCount(0);
  expect(searches).toHaveLength(1);
  expect(searches[0]).toContain('q=Parque+Uno%2C+Lima');

  await page.reload();
  await expect(where(page)).toContainText(PARK_LABEL);
  await where(page).getByRole('button', { name: 'Cambiar' }).click();
  await expect(page.getByLabel(ADDRESS_FIELD)).toBeFocused();
});

test('nothing found: an example and the map; a failed search: retry or the GPS', async ({
  page,
}) => {
  await page.goto('/');
  await searchHomeAddress(page, 'Parque Uno');
  await expect(page.getByRole('button', { name: PARK_LABEL })).toBeVisible();
  let answers = 0;
  await page.route(GEOCODER, (route) => {
    answers += 1;
    return answers === 1
      ? route.fulfill({ contentType: 'application/json', body: '[]' })
      : route.fulfill({ status: 503, body: '' });
  });
  await page.getByLabel(ADDRESS_FIELD).fill('Calle que no existe 1');
  await page.getByRole('button', { name: 'Buscar', exact: true }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'No encontramos esa dirección' }),
  ).toContainText('solo con la calle y el distrito');

  await expect(page.getByRole('button', { name: 'Buscar', exact: true })).not.toHaveAttribute(
    'aria-busy',
    'true',
  );
  await page.getByLabel(ADDRESS_FIELD).fill('Calle que no existe 2');
  await page.getByRole('button', { name: 'Buscar', exact: true }).click();
  const failed = page.getByRole('alert').filter({ hasText: 'no responde' });
  await expect(failed.getByRole('button', { name: 'Usar mi ubicación' })).toBeVisible();
  await page.unroute(GEOCODER);
  await page.route(GEOCODER, (route) =>
    route.fulfill({ contentType: 'application/json', body: JSON.stringify([]) }),
  );
  await failed.getByRole('button', { name: 'Reintentar' }).click();
  const nothing = page.getByRole('status').filter({ hasText: 'No encontramos esa dirección' });
  await nothing.getByRole('button', { name: OPEN_MAP }).click();
  await expect(page.getByRole('group', { name: /Mapa para marcar/ })).toBeVisible();
});

test('a tap on the map is a point too; without one the button says what is missing', async ({
  page,
}) => {
  await page.goto('/');
  await openHomeMap(page);
  await expect(page.locator('.leaflet-container')).toBeVisible();

  await page.getByRole('button', { name: CONFIRM_POINT }).click();
  await expect(page.getByText(/Primero toca el mapa/)).toBeVisible();
  await page.getByRole('group', { name: /Mapa para marcar/ }).click();
  await expect(page.getByText('Marca puesta.')).toBeVisible();
  await page.getByRole('button', { name: CONFIRM_POINT }).click();

  await expect(where(page)).toContainText('Punto marcado en el mapa');
});

// ux-reviewer, 2026-12-22: after the tap the line and its button stayed under the edge.
const tapTheMapAndSeeTheAnswer = async (page: Page) => {
  await page.goto('/');
  await openHomeMap(page);
  await expect(page.locator('.leaflet-container')).toBeVisible();
  await page.getByRole('group', { name: /Mapa para marcar/ }).click();
  await expect(page.getByText('Marca puesta.')).toBeInViewport({ ratio: 1 });
  const confirm = page.getByRole('button', { name: CONFIRM_POINT });
  await expect.poll(() => isInPlainView(confirm)).toBe(true);
};

test('a tap on the map brings its answer and "Buscar desde este punto" into view', async ({
  page,
}) => {
  await tapTheMapAndSeeTheAnswer(page);
});

test.describe('on a small phone', () => {
  test.use({ viewport: { width: 360, height: 640 } });

  test('a tap on the map brings its answer into view at 360 × 640 as well', async ({ page }) => {
    await tapTheMapAndSeeTheAnswer(page);
  });
});
