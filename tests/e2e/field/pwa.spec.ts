// PLAN 7.1 and 7.2: Hornilla installs and opens without a connection. Every other spec runs with
// the service worker blocked (playwright.config.ts); here it is allowed, on the production-like
// build that `vite preview` serves.
import { type Browser, expect, type Page, test } from '@playwright/test';
import { uniqueTag } from '../support/emulator-admin';
import { createDriverWithoutShift, signInStaff } from '../support/staff-actions';
import { openHomeCoordinates } from '../support/home-point';
import { dismissStorageNotice } from '../support/storage-notice';
import { publishWorkerVersion } from '../support/worker-version';

test.use({ serviceWorkers: 'allow' });
// The worker, the manifest and the install offer do not depend on the size of the screen (the
// role walker and pwa-street look at both sizes): once is enough.
test.skip(
  ({ isMobile }) => !isMobile,
  'Not about the screen size: runs once, under the phone project',
);

const OFFLINE_BANNER = 'Sin conexión. Mostrando lo último que se guardó.';
const NEW_VERSION = 'Hay una versión nueva de Hornilla.';
const UNSAVED = 'Lo que escribiste y no enviaste se perderá si actualizas ahora.';
const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

const needsEmulators = () =>
  test.skip(
    process.env.E2E_EMULATORS !== 'true',
    'Needs the seeded emulators: run with E2E_EMULATORS=true',
  );

/** Waits until the service worker installed everything and controls this page. */
async function waitForWorker(page: Page) {
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect
    .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null))
    .toBe(true);
}

/** Width and height written in the header of a PNG file. */
function pngSize(body: Buffer): string {
  return `${body.readUInt32BE(16)}x${body.readUInt32BE(20)}`;
}

test('the manifest is valid and every icon it lists is a PNG of its size', async ({ page }) => {
  await page.goto('/');
  const manifestHref = await page.locator('link[rel="manifest"]').getAttribute('href');
  expect(manifestHref).toBe('/manifest.webmanifest');
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute(
    'href',
    '/icons/apple-touch-icon-180.png',
  );

  const manifest = await (await page.request.get('/manifest.webmanifest')).json();
  expect(manifest).toMatchObject({
    name: 'Hornilla',
    short_name: 'Hornilla',
    start_url: '/',
    scope: '/',
    display: 'standalone',
  });
  const purposes = manifest.icons.map((icon: { purpose: string }) => icon.purpose);
  expect(purposes).toContain('any');
  expect(purposes).toContain('maskable');
  const icons = [...manifest.icons, { src: '/icons/apple-touch-icon-180.png', sizes: '180x180' }];
  for (const icon of icons) {
    const response = await page.request.get(icon.src);
    expect(response.headers()['content-type'], icon.src).toContain('image/png');
    expect(pngSize(await response.body()), icon.src).toBe(icon.sizes);
  }
});

test('after the first visit the app opens without a connection and says so', async ({
  page,
  context,
}) => {
  needsEmulators();
  await dismissStorageNotice(context);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Pide tu gas');
  await waitForWorker(page);

  await context.setOffline(true);
  await page.reload();

  await expect(page.getByRole('heading', { level: 1 })).toContainText('Pide tu gas');
  await expect(page.getByText(OFFLINE_BANNER)).toBeVisible();
  // A screen never opened before also opens: the code of every screen is on the device.
  await page.goto('/cookies');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Cookies');
  await expect(page.getByText(OFFLINE_BANNER)).toBeVisible();
});

test.describe('a new version', () => {
  // The new version reaches only this test's context (support/worker-version.ts): the build
  // the other workers share is never touched.
  test('waits for the person, asks first if something was typed, then takes over', async ({
    page,
    context,
  }) => {
    needsEmulators();
    await dismissStorageNotice(context);
    await page.goto('/');
    await waitForWorker(page);
    const notice = page.getByRole('region', { name: 'Versión nueva' });

    await publishWorkerVersion(page);
    await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.update());

    await expect(notice).toContainText(NEW_VERSION);
    // Nothing reloads by itself: what was typed is still there.
    await openHomeCoordinates(page);
    const field = page.getByLabel('Coordenadas del punto');
    await field.fill('-12.0464');
    // By keyboard: the question takes the focus to the safe answer, so a second Enter keeps
    // what was typed instead of losing it.
    await notice.getByRole('button', { name: 'Actualizar' }).focus();
    await page.keyboard.press('Enter');
    await expect(notice).toContainText(UNSAVED);
    await expect(notice.getByRole('button', { name: 'Seguir editando' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(notice).toContainText(NEW_VERSION);
    await expect(field).toHaveValue('-12.0464');
    // The button that held the focus went: it is back on the field being edited.
    await expect(field).toBeFocused();

    await notice.getByRole('button', { name: 'Actualizar' }).click();
    await notice.getByRole('button', { name: 'Actualizar igual' }).click();

    await expect(notice).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Pide tu gas');
    await expect
      .poll(() =>
        page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.waiting),
      )
      .toBeFalsy();
  });

  // CI runs four workers on one server: a version published by one test reaches no other.
  test('a new version published in one browser does not reach another', async ({
    page,
    browser,
  }) => {
    const other = await browser.newContext({ serviceWorkers: 'allow' });
    const otherPage = await other.newPage();
    for (const tab of [page, otherPage]) {
      await tab.goto('/');
      await waitForWorker(tab);
    }
    await publishWorkerVersion(page);
    const update = (tab: Page) =>
      tab.evaluate(async () => {
        const registration = await navigator.serviceWorker.getRegistration();
        await registration?.update();
        return Boolean(registration?.waiting ?? registration?.installing);
      });
    await expect.poll(() => update(page)).toBe(true);
    expect(await update(otherPage)).toBe(false);
    await other.close();
  });
});

type DriverBrowser = { userAgent?: string; serviceWorkers?: 'allow' | 'block' };

/**
 * A driver who never opened a shift, on `/reparto`. The worker is blocked unless asked for: the
 * install offer needs none, and installing it downloads the whole app again.
 */
async function idleDriver(browser: Browser, tag: string, options: DriverBrowser = {}) {
  const context = await browser.newContext({ serviceWorkers: 'block', ...options });
  await dismissStorageNotice(context);
  const page = await context.newPage();
  await signInStaff(page, await createDriverWithoutShift(tag));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sin jornada aprobada.');
  return { context, page };
}

/** What Chromium hands the page when it can be installed (headless never fires it). */
async function offerInstall(page: Page) {
  await page.evaluate(() => {
    const offer = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt: () => {
        document.body.dataset.installAsked = 'yes';
        return Promise.resolve();
      },
      userChoice: Promise.resolve({ outcome: 'dismissed' }),
    });
    window.dispatchEvent(offer);
  });
}

test('the driver is offered to install, can do it and can close it for good', async ({
  browser,
}, testInfo) => {
  needsEmulators();
  const { context, page } = await idleDriver(browser, uniqueTag(testInfo));
  const card = page.getByRole('region', { name: 'Instalar Hornilla' });
  await expect(card).toHaveCount(0);

  await offerInstall(page);
  await card.getByRole('button', { name: 'Instalar' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-install-asked', 'yes');

  await offerInstall(page);
  await card.getByRole('button', { name: 'Ahora no' }).click();
  await expect(card).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sin jornada aprobada.');
  await offerInstall(page);
  await expect(card).toHaveCount(0);

  // Closed on the home, it still has a way: the quiet panel of their account.
  await page.getByRole('link', { name: 'Cuenta' }).first().click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tu cuenta.');
  await offerInstall(page);
  await page.getByRole('button', { name: 'Instalar' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-install-asked', 'yes');
  await context.close();
});

test('on an iPhone the driver reads the Share steps and can close them', async ({
  browser,
}, testInfo) => {
  needsEmulators();
  const { context, page } = await idleDriver(browser, uniqueTag(testInfo), {
    userAgent: IPHONE_SAFARI,
  });
  const card = page.getByRole('region', { name: 'Instalar Hornilla' });

  await expect(card).toContainText('Compartir');
  await expect(card).toContainText('Agregar a inicio');
  await expect(card.getByRole('button', { name: 'Instalar' })).toHaveCount(0);
  await card.getByRole('button', { name: 'Entendido' }).click();
  await expect(card).toHaveCount(0);
  await context.close();
});

// docs/legal/cookies.md: the files of the app are kept, never data of a person. Firestore, Auth
// and the Realtime Database keep their own copy, which signing out erases (PLAN 2.9).
test('the worker keeps only files of the app, nothing of the signed-in person', async ({
  browser,
}, testInfo) => {
  needsEmulators();
  const { context, page } = await idleDriver(browser, uniqueTag(testInfo), {
    serviceWorkers: 'allow',
  });
  await waitForWorker(page);
  await page.getByRole('link', { name: 'Abrir jornada' }).first().click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tu jornada.');

  const cached = await page.evaluate(async () => {
    const urls: string[] = [];
    for (const name of await caches.keys()) {
      const cache = await caches.open(name);
      urls.push(...(await cache.keys()).map((request) => request.url));
    }
    return urls;
  });

  expect(cached.length).toBeGreaterThan(0);
  const origin = new URL(page.url()).origin;
  const appFile =
    /^\/(assets\/[^/]+|icons\/[^/]+\.png|index\.html|favicon\.svg|google-g\.svg|manifest\.webmanifest)$/;
  for (const url of cached) {
    expect(new URL(url).origin, url).toBe(origin);
    expect(new URL(url).pathname, url).toMatch(appFile);
  }
  await context.close();
});
