// Field conditions of the finder of the home (field-tester, PLAN 4.8): no signal, two bars, a
// geocoder that fails and a modest phone. The geocoder and the tiles are never the real ones.
// A test marked `test.fail()` is a defect found on 2026-12-22: it says what should happen and
// starts failing the run once it is fixed.
import { type BrowserContext, expect, type Page, test } from '@playwright/test';
import { currentLane, lanePorts } from '../../../scripts/lane-ports.mjs';
import { SEED_CUSTOMER_LOCATION } from '../../seed/data';
import { ADDRESS_FIELD, OPEN_MAP, PARK_LABEL } from '../support/home-point';
import { stubMapServices } from '../support/order-fixtures';
import { dismissStorageNotice } from '../support/storage-notice';

test.skip(
  process.env.E2E_EMULATORS !== 'true',
  'Needs the seeded emulators: run with E2E_EMULATORS=true',
);
test.skip(({ isMobile }) => !isMobile, 'The finder in the street is a phone: runs once');

const GEOCODER = /^https:\/\/nominatim\.openstreetmap\.org\/search/;
const NOBODY = 'Todavía no hay distribuidoras en tu zona.';
const NO_MAP = /No pudimos abrir el mapa/;
const FIRESTORE_EMULATOR = new RegExp(`:${lanePorts(currentLane()).firestore}/`);

const searchButton = (page: Page) => page.getByRole('button', { name: /^(Buscar|Buscando…)$/ });
const results = (page: Page) => page.getByRole('article');

async function searchAddress(page: Page) {
  await page.getByLabel(ADDRESS_FIELD).fill('Parque Uno, Lima');
  await searchButton(page).click();
}
async function atTheCustomer(context: BrowserContext) {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({
    latitude: SEED_CUSTOMER_LOCATION.lat,
    longitude: SEED_CUSTOMER_LOCATION.lng,
  });
}
/** The first request for a file of the app matching `name` is lost on the way. */
async function loseOnce(page: Page, name: string) {
  let isLost = false;
  await page.route(new RegExp(`/assets/${name}-[^/]*\\.js$`), (route) => {
    if (isLost) return route.continue();
    isLost = true;
    return route.abort('internetdisconnected');
  });
}

test.beforeEach(async ({ page }) => {
  await dismissStorageNotice(page);
  await stubMapServices(page);
});

test('before the map was ever downloaded, no signal is explained', async ({ page, context }) => {
  await page.goto('/');
  await context.setOffline(true);
  await expect(searchButton(page)).toBeDisabled();
  await expect(page.getByText(/la búsqueda necesita internet/)).toBeVisible();
  await page.getByRole('button', { name: OPEN_MAP }).click();
  await expect(page.getByText(NO_MAP)).toBeVisible();
});

const FAILURES = [
  { name: 'that never answers', status: 0, text: 'La búsqueda tardó demasiado.' },
  { name: 'that answers 429', status: 429, text: 'no responde ahora' },
  { name: 'that answers 500', status: 500, text: 'no responde ahora' },
];
for (const failure of FAILURES) {
  test(`a geocoder ${failure.name} leaves a retry and the other ways`, async ({ page }) => {
    await page.route(GEOCODER, (route) =>
      failure.status === 0 ? undefined : route.fulfill({ status: failure.status, body: '' }),
    );
    await page.goto('/');
    await searchAddress(page);
    const alert = page.getByRole('alert');
    await expect(alert).toContainText(failure.text);
    await expect(alert.getByRole('button', { name: 'Usar mi ubicación' })).toBeVisible();
    await page.unroute(GEOCODER);
    await stubMapServices(page);
    await alert.getByRole('button', { name: 'Reintentar' }).click();
    await expect(page.getByRole('button', { name: PARK_LABEL })).toBeVisible();
  });
}

test('signal lost before tapping a result: "Reintentar" brings the list back', async ({
  page,
  context,
}) => {
  await page.goto('/');
  await searchAddress(page);
  const found = page.getByRole('button', { name: PARK_LABEL });
  await expect(found).toBeVisible();
  await context.setOffline(true);
  await found.click();
  await expect(page.getByRole('heading', { name: 'Sin conexión.' })).toBeVisible();
  await context.setOffline(false);
  await page.getByRole('button', { name: 'Reintentar' }).click();
  await expect(results(page).first()).toBeVisible();
});

test.describe('installed', () => {
  test.use({ serviceWorkers: 'allow' });
  test('without signal the home opens with the point and the list last seen', async ({
    page,
    context,
  }) => {
    await page.goto('/');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await expect
      .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null))
      .toBe(true);
    await searchAddress(page);
    await page.getByRole('button', { name: PARK_LABEL }).click();
    await expect(results(page)).toHaveCount(2);

    await context.setOffline(true);
    await page.reload();

    await expect(page.getByText('Sin conexión. Mostrando lo último')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Dónde entregar' })).toContainText(PARK_LABEL);
    await expect(results(page)).toHaveCount(2);
  });

  test('DEFECT: without signal and nothing saved, it must not say that nobody delivers', async ({
    page,
    context,
  }) => {
    await page.goto('/');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await expect
      .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null))
      .toBe(true);
    await atTheCustomer(context);
    await context.setOffline(true);
    await page.getByRole('button', { name: 'Usar mi ubicación' }).click();
    const nobody = page.getByRole('heading', { name: NOBODY });
    await expect(nobody.or(page.getByRole('heading', { name: 'Sin conexión.' }))).toBeVisible();
    test.fail(true, 'An empty answer from the cache is shown as "nobody delivers here".');
    await expect(nobody).toHaveCount(0, { timeout: 2_000 });
  });
});

test('DEFECT: two bars (online, database unreachable) must not say that nobody delivers', async ({
  page,
  context,
}) => {
  await atTheCustomer(context);
  await context.route(FIRESTORE_EMULATOR, (route) => route.abort('connectionfailed'));
  await page.goto('/');
  await page.getByRole('button', { name: 'Usar mi ubicación' }).click();
  const nobody = page.getByRole('heading', { name: NOBODY });
  const failed = page.getByRole('heading', { name: /^(Sin conexión\.|No pudimos buscar)/ });
  await expect(nobody.or(failed)).toBeVisible({ timeout: 40_000 });
  test.fail(true, 'An empty answer from the cache is shown as "nobody delivers here".');
  await expect(nobody).toHaveCount(0, { timeout: 2_000 });
});

test('DEFECT: the map that did not download must open once the signal is back', async ({
  page,
}) => {
  await loseOnce(page, 'point-picker');
  await page.goto('/');
  const toggle = page.getByRole('button', { name: OPEN_MAP });
  await toggle.click();
  await expect(page.getByText(NO_MAP)).toBeVisible();
  await toggle.click();
  await toggle.click();
  test.fail(true, 'React.lazy keeps the fallback until the page is reloaded.');
  await expect(page.getByRole('group', { name: /Mapa para marcar/ })).toBeVisible({
    timeout: 5_000,
  });
});

test('DEFECT: the results that did not download must show on the next "Buscar"', async ({
  page,
}) => {
  await loseOnce(page, 'address-results');
  await page.goto('/');
  await searchAddress(page);
  await expect(page.getByText(/No pudimos abrir el buscador/)).toBeVisible();
  await searchButton(page).click();
  test.fail(true, 'React.lazy keeps the fallback until the page is reloaded.');
  await expect(page.getByRole('button', { name: PARK_LABEL })).toBeVisible({ timeout: 5_000 });
});

test('on a modest phone the address, the map and the pin work at 360 px', async ({
  page,
  context,
}) => {
  test.slow();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto('/');
  await searchAddress(page);
  await expect(page.getByRole('button', { name: PARK_LABEL })).toBeVisible();
  await page.getByRole('button', { name: OPEN_MAP }).click();
  const map = page.locator('.leaflet-container');
  await map.click({ position: { x: 150, y: 100 } });
  await expect(page.getByText(/^Marca puesta/)).toBeVisible();
  await page.getByRole('button', { name: 'Buscar desde este punto' }).click();
  await expect(page.getByRole('region', { name: 'Dónde entregar' })).toContainText(
    'Punto marcado en el mapa',
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(
    0,
  );
});
