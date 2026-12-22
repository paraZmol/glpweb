// Quality (testing-strategy §7): how much JavaScript each route downloads, and that Firebase
// and every role area stay out of the first load of the home. Weight is the gzip of what a
// cold browser fetched until the screen was ready. It runs once, under the desktop project:
// the phone downloads the same files.
import { expect, test } from '@playwright/test';
import { reportMeasure } from '../support/measure';
import { SEED_ORDER_IDS, SEED_USERS } from '../../seed/data';
import { openHomeMap, PARK_LABEL, searchHomeAddress } from '../support/home-point';
import { SEED_HOME_PATH, signInAs } from '../support/sign-in';
import { dismissStorageNotice } from '../support/storage-notice';
import { chunkName, firstLoadHrefs, totalKb, trackScripts } from '../support/script-weight';

test.skip(
  process.env.E2E_EMULATORS !== 'true',
  'Needs the seeded emulators: run with E2E_EMULATORS=true',
);
test.skip(({ isMobile }) => isMobile, 'The files are the same on the phone: it runs once');

/** testing-strategy §7: JavaScript of the first load of the public page, in KB of gzip. */
const FIRST_LOAD_BUDGET_KB = 200;
/**
 * A screen of an area: its area, the shared code and Firebase (about 193 KB of the 507 KB of
 * /central/pedidos with firebase 13.5; PLAN §11, 2026-12-15;
 * 538 with the phase 5 screens, 530 once the shifts left the office chunk,
 * PLAN §11, 2026-12-16; the service worker and its "new version" notice add 1.9 KB that every
 * route loads after its first paint and still fit, 521.3 at most, PLAN §11, 2026-12-17).
 */
const ROUTE_BUDGET_KB = 530;

test('home: the first load is within budget and leaves Firebase and the role areas apart', async ({
  browser,
}, testInfo) => {
  const context = await browser.newContext();
  await dismissStorageNotice(context);
  const page = await context.newPage();
  const scripts = trackScripts(page);
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('button', { name: 'Usar mi ubicación' })).toBeVisible();
  const hrefs = await firstLoadHrefs(page);
  // The header asks Firebase who is here: when the entry link shows, that chunk has arrived.
  await expect(page.getByRole('link', { name: 'Ingresar' }).first()).toBeVisible();
  const fetched = await scripts.settle();
  const first = fetched.filter((script) => hrefs.some((href) => href.endsWith(script.file)));
  const later = fetched.filter((script) => !first.includes(script));
  const line = (files: typeof fetched) =>
    files.map((file) => `${chunkName(file.file)} ${file.kb.toFixed(1)}`).join(', ');
  reportMeasure(
    testInfo,
    'weight',
    `first load ${totalKb(first).toFixed(1)} KB (${line(first)}); later ${totalKb(later).toFixed(1)} KB (${line(later)})`,
  );
  expect(totalKb(first)).toBeLessThanOrEqual(FIRST_LOAD_BUDGET_KB);
  const names = first.map((script) => chunkName(script.file));
  for (const heavy of ['firebase', 'office', 'driver', 'customer', 'platform', 'account']) {
    expect(names, `${heavy} must load apart`).not.toContain(heavy);
  }
  await context.close();
});

// PLAN 4.8: the geocoder, its answers and the map of "Entregar en" download only when used.
test('home: the address search and the map arrive only when the person opens them', async ({
  browser,
}, testInfo) => {
  const context = await browser.newContext();
  await dismissStorageNotice(context);
  const page = await context.newPage();
  const scripts = trackScripts(page);
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Ingresar' }).first()).toBeVisible();
  const before = (await scripts.settle()).map((script) => chunkName(script.file));

  await searchHomeAddress(page, 'Parque Uno, Lima');
  await expect(page.getByRole('button', { name: PARK_LABEL })).toBeVisible();
  await openHomeMap(page);
  await expect(page.locator('.leaflet-container')).toBeVisible();
  const opened = (await scripts.settle()).filter(
    (script) => !before.includes(chunkName(script.file)),
  );
  const names = opened.map((script) => chunkName(script.file));
  reportMeasure(
    testInfo,
    'weight',
    `home picker ${totalKb(opened).toFixed(1)} KB (${opened.map((s) => `${chunkName(s.file)} ${s.kb.toFixed(1)}`).join(', ')})`,
  );
  for (const lazyPart of [
    'address-search',
    'address-results',
    'point-picker',
    'leaflet-provider',
  ]) {
    expect(before, `${lazyPart} must wait for the tap`).not.toContain(lazyPart);
    expect(names, `${lazyPart} arrives with the tap`).toContain(lazyPart);
  }
  await context.close();
});

const ROUTES_OF_THE_PLANT = [
  { path: '/central/stock', ready: 'Stock de planta' },
  { path: '/central/promociones', ready: 'Promociones' },
  { path: '/central/vehiculos', ready: 'Vehículos' },
  // Phase 4: the live board and shifts of the central, the map stays out of both.
  { path: '/central/pedidos', ready: 'Pedidos' },
  { path: '/central/jornadas', ready: 'Jornadas' },
  // Phase 8: the reports, in a chunk of their own.
  { path: '/central/reportes', ready: 'Reportes' },
] as const;

const ROUTES_OF_THE_STREET = [
  { path: '/reparto', user: 'driverA' },
  { path: '/reparto/jornada', user: 'driverB' },
  { path: `/pedidos/${SEED_ORDER_IDS.pendingB}?d=gas-demo-sur`, user: 'customer' },
  // Phase 9: the platform home of the super admin, with its trials about to end.
  { path: '/plataforma', user: 'admin' },
] as const;

for (const route of ROUTES_OF_THE_PLANT) {
  test(`${route.path}: weight of the route is reported and bounded`, async ({
    browser,
  }, testInfo) => {
    // The session is opened in one context and carried to a cold one: nothing is cached there.
    const signedIn = await browser.newContext();
    await dismissStorageNotice(signedIn);
    await signInAs(await signedIn.newPage(), SEED_USERS.ownerA, '/central');
    const state = await signedIn.storageState({ indexedDB: true });
    await signedIn.close();
    const context = await browser.newContext({ storageState: state });
    const page = await context.newPage();
    const scripts = trackScripts(page);
    await page.goto(route.path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const fetched = await scripts.settle();
    reportMeasure(
      testInfo,
      'weight',
      `${route.path}: ${totalKb(fetched).toFixed(1)} KB gzip (${fetched
        .map((file) => `${chunkName(file.file)} ${file.kb.toFixed(1)}`)
        .join(', ')})`,
    );
    expect(fetched.map((file) => chunkName(file.file))).not.toContain('leaflet-provider');
    expect(totalKb(fetched)).toBeLessThanOrEqual(ROUTE_BUDGET_KB);
    await context.close();
  });
}

for (const route of ROUTES_OF_THE_STREET) {
  test(`${route.path}: weight of the route is reported, bounded and without the map`, async ({
    browser,
  }, testInfo) => {
    const signedIn = await browser.newContext();
    await dismissStorageNotice(signedIn);
    await signInAs(await signedIn.newPage(), SEED_USERS[route.user], SEED_HOME_PATH[route.user]);
    const state = await signedIn.storageState({ indexedDB: true });
    await signedIn.close();
    const context = await browser.newContext({ storageState: state });
    const page = await context.newPage();
    const scripts = trackScripts(page);
    await page.goto(route.path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const fetched = await scripts.settle();
    reportMeasure(
      testInfo,
      'weight',
      `${route.path}: ${totalKb(fetched).toFixed(1)} KB gzip, without the map: ${!fetched.some(
        (file) => chunkName(file.file) === 'leaflet-provider',
      )}`,
    );
    expect(totalKb(fetched)).toBeLessThanOrEqual(ROUTE_BUDGET_KB);
    expect(fetched.map((file) => chunkName(file.file))).not.toContain('leaflet-provider');
    await context.close();
  });
}
