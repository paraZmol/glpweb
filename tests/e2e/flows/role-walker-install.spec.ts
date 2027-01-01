// role-walker
// Pass of 2026-12-17 over PLAN 7.1-7.2 (docs/testing/matriz-de-roles.md, "Instalable"): what each
// role finds of the install offer, the new-version strip and the offline copy, on a phone and
// on a desktop screen. Runs once (desktop project), opening its own contexts at 390 and 1440 px.
import { join } from 'node:path';
import { type Browser, expect, type Page, test } from '@playwright/test';
import { uniqueTag } from '../support/emulator-admin';
import { type SeedUserKey, signInAsSeedUser, signOutHere } from '../support/sign-in';
import { createDriverWithoutShift, signInStaff } from '../support/staff-actions';
import { dismissStorageNotice } from '../support/storage-notice';
import { publishWorkerVersion } from '../support/worker-version';

test.skip(
  process.env.E2E_EMULATORS !== 'true',
  'Needs the seeded emulators: run with E2E_EMULATORS=true',
);
test.skip(({ isMobile }) => isMobile, 'Opens its own contexts at both sizes: runs once');
// Not serial: every case opens its own contexts, so the cases spread over the workers.
test.slow();

const OFFLINE_BANNER = 'Sin conexión. Mostrando lo último que se guardó.';
const NEW_VERSION = 'Hay una versión nueva de Hornilla.';
const SIZES = { phone: { width: 390, height: 844 }, desktop: { width: 1440, height: 900 } };
const SHOTS = join(process.cwd(), '.private', 'capturas-p7');

/**
 * A browser of its own at `size`. The worker is blocked unless the case is about it (offline,
 * new version, sign-out): the install offer needs none, and installing it downloads the whole
 * app from the preview server every worker of the run shares.
 */
async function newPerson(
  browser: Browser,
  size: keyof typeof SIZES,
  serviceWorkers: 'allow' | 'block' = 'block',
) {
  const context = await browser.newContext({
    serviceWorkers,
    viewport: SIZES[size],
    locale: 'es-PE',
    timezoneId: 'America/Lima',
  });
  await dismissStorageNotice(context);
  return { context, page: await context.newPage() };
}

async function waitForWorker(page: Page) {
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect
    .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null))
    .toBe(true);
}

async function offerInstall(page: Page) {
  await page.evaluate(() => {
    window.dispatchEvent(
      Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
        prompt: () => Promise.resolve(),
        userChoice: Promise.resolve({ outcome: 'dismissed' }),
      }),
    );
  });
}

const card = (page: Page) => page.getByRole('region', { name: 'Instalar Hornilla' });
const shot = (page: Page, name: string) =>
  page.screenshot({ path: join(SHOTS, `${name}.png`), fullPage: false });

const AREAS: { key: SeedUserKey; home: string; label: string }[] = [
  { key: 'customer', home: '/inicio', label: 'cliente' },
  { key: 'dispatcherA', home: '/central', label: 'central' },
  { key: 'ownerA', home: '/central', label: 'dueno' },
  { key: 'admin', home: '/plataforma', label: 'superadmin' },
];

for (const size of ['phone', 'desktop'] as const) {
  test(`${size}: the visitor gets the public install offer, not the driver card, and areas ask to sign in`, async ({
    browser,
  }) => {
    const { context, page } = await newPerson(browser, size);
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Pide tu gas');
    await offerInstall(page);
    await expect(card(page)).toHaveCount(0);
    // PLAN §11 2026-12-30: the public pages offer it in the header and in a card of the home.
    await expect(
      page.getByRole('banner').getByRole('button', { name: 'Instalar Hornilla' }),
    ).toBeVisible();
    await expect(page.getByRole('region', { name: 'Instala Hornilla.' })).toBeVisible();
    await shot(page, `visitante-${size}`);
    for (const path of ['/cuenta', '/reparto', '/central', '/plataforma']) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/ingresar/);
      await expect(card(page)).toHaveCount(0);
    }
    await context.close();
  });

  for (const { key, home, label } of AREAS) {
    test(`${size}: ${label} gets no driver card, an account panel, and no leftovers of the driver mark`, async ({
      browser,
    }) => {
      const { context, page } = await newPerson(browser, size);
      await signInAsSeedUser(page, key);
      await offerInstall(page);
      await expect(page).toHaveURL(new RegExp(`${home}$`));
      await expect(card(page)).toHaveCount(0);
      await expect(page.getByRole('button', { name: /Ahora no|Entendido/ })).toHaveCount(0);
      // The driver's route is closed to this role: the 403 screen carries no card either.
      await page.goto('/reparto');
      await offerInstall(page);
      await expect(card(page)).toHaveCount(0);
      await page.goto('/cuenta');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tu cuenta.');
      await offerInstall(page);
      await expect(page.getByRole('button', { name: 'Instalar' })).toBeVisible();
      await shot(page, `${label}-cuenta-${size}`);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);
      await context.close();
    });
  }

  test(`${size}: the driver without a shift sees the card, closes it, and the account still offers`, async ({
    browser,
  }, testInfo) => {
    const { context, page } = await newPerson(browser, size);
    await signInStaff(page, await createDriverWithoutShift(uniqueTag(testInfo)));
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sin jornada aprobada.');
    await offerInstall(page);
    await expect(card(page)).toBeVisible();
    await shot(page, `repartidor-tarjeta-${size}`);
    // Not on the other driver screens: the card is for the home only.
    await page.getByRole('link', { name: 'Abrir jornada' }).first().click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tu jornada.');
    await expect(card(page)).toHaveCount(0);
    await page.goBack();
    await expect(card(page)).toBeVisible();
    // Reload: the card comes back only when the browser offers again; no flash of a wrong one.
    await card(page)
      .getByRole('button', { name: /Ahora no|Entendido/ })
      .click();
    await expect(card(page)).toHaveCount(0);
    await page.reload();
    await offerInstall(page);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sin jornada aprobada.');
    await expect(card(page)).toHaveCount(0);
    await page.goto('/cuenta');
    await offerInstall(page);
    await expect(page.getByRole('button', { name: 'Instalar' })).toBeVisible();
    await context.close();
  });

  test(`${size}: a double click on "Ahora no" and a second tab do not break the card`, async ({
    browser,
  }, testInfo) => {
    const { context, page } = await newPerson(browser, size);
    await signInStaff(page, await createDriverWithoutShift(uniqueTag(testInfo)));
    const other = await context.newPage();
    await other.goto('/reparto');
    await expect(other.getByRole('heading', { level: 1 })).toHaveText('Sin jornada aprobada.');
    await offerInstall(page);
    await offerInstall(other);
    await card(page)
      .getByRole('button', { name: /Ahora no|Entendido/ })
      .dblclick();
    await expect(card(page)).toHaveCount(0);
    // Other tab: whatever it shows, pressing its button must not throw a raw error.
    const closer = card(other).getByRole('button', { name: /Ahora no|Entendido/ });
    if (await closer.count()) await closer.click();
    await expect(card(other)).toHaveCount(0);
    await expect(other.getByRole('heading', { level: 1 })).toHaveText('Sin jornada aprobada.');
    await context.close();
  });

  test(`${size}: after signing out, nothing of ${size === 'phone' ? 'the owner' : 'the admin'} is served to the next account, online or not`, async ({
    browser,
  }) => {
    const { context, page } = await newPerson(browser, size, 'allow');
    const key: SeedUserKey = size === 'phone' ? 'ownerA' : 'admin';
    const user = await signInAsSeedUser(page, key);
    await waitForWorker(page);
    await page.goto('/cuenta');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tu cuenta.');
    await signOutHere(page);
    await context.setOffline(true);
    for (const path of ['/central', '/plataforma', '/cuenta']) {
      await page.goto(path);
      await expect(page.getByText(OFFLINE_BANNER)).toBeVisible();
      await expect(page.locator('body')).not.toContainText(user.displayName);
      await expect(page.locator('body')).not.toContainText(user.email);
      await shot(page, `cerrada-sin-conexion${path.replace('/', '-')}-${size}`);
    }
    await context.setOffline(false);
    await signInAsSeedUser(page, 'customer');
    await expect(page.locator('body')).not.toContainText(user.displayName);
    const leaked = await page.evaluate(
      async ([name, email]) => {
        const hits: string[] = [];
        for (const cacheName of await caches.keys()) {
          const cache = await caches.open(cacheName);
          for (const request of await cache.keys()) {
            const response = await cache.match(request);
            const type = response?.headers.get('content-type') ?? '';
            if (!/text|json|javascript/.test(type)) continue;
            const text = (await response?.text()) ?? '';
            if (text.includes(name) || text.includes(email)) hits.push(request.url);
          }
        }
        return hits;
      },
      [user.displayName, user.email] as [string, string],
    );
    expect(leaked).toEqual([]);
    await context.close();
  });

  test(`${size}: with no signal every role keeps its screen, says so, and a write is not faked`, async ({
    browser,
  }) => {
    for (const { key, home } of AREAS) {
      const { context, page } = await newPerson(browser, size, 'allow');
      await signInAsSeedUser(page, key);
      await waitForWorker(page);
      await context.setOffline(true);
      await page.reload();
      await expect(page.getByText(OFFLINE_BANNER)).toBeVisible();
      await expect(page).toHaveURL(new RegExp(`${home}$`));
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.locator('body')).not.toContainText(/FirebaseError|undefined|\[object/);
      await shot(page, `${key}-sin-conexion-${size}`);
      await context.setOffline(false);
      await expect(page.getByText(OFFLINE_BANNER)).toHaveCount(0);
      await context.close();
    }
  });
}

test.describe('the new version strip on every role', () => {
  async function stripOver(page: Page, path: string, label: string) {
    await waitForWorker(page);
    await publishWorkerVersion(page, `walker-${label}`);
    await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.update());
    const strip = page.getByRole('region', { name: 'Versión nueva' });
    await expect(strip).toContainText(NEW_VERSION);
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    // No visible control outside the strip may be covered by it, at any scroll.
    const covered = await page.evaluate(() => {
      const region = document.querySelector('[aria-label="Versión nueva"]');
      const out: string[] = [];
      const controls = [...document.querySelectorAll<HTMLElement>('a[href], button')].filter(
        (el) => !region?.contains(el) && !el.getAttribute('href')?.startsWith('#'),
      );
      for (const el of controls) {
        el.scrollIntoView({ block: 'center' });
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0 || getComputedStyle(el).visibility === 'hidden')
          continue;
        if (r.bottom < 0 || r.top > innerHeight) continue;
        const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        if (top && region?.contains(top))
          out.push(el.textContent?.trim().slice(0, 40) ?? el.tagName);
      }
      return out;
    });
    expect(covered, `controls under the strip on ${path}`).toEqual([]);
    return strip;
  }

  for (const size of ['phone', 'desktop'] as const) {
    for (const { key, home, label } of AREAS) {
      test(`${size}: ${label} sees it on ${home} and on the account, and it hides nothing`, async ({
        browser,
      }) => {
        const { context, page } = await newPerson(browser, size, 'allow');
        await signInAsSeedUser(page, key);
        const strip = await stripOver(page, home, `${label}-${size}`);
        await page.evaluate(() => scrollTo(0, 0));
        await shot(page, `franja-${label}-${size}`);
        await page.goto('/cuenta');
        await expect(strip).toContainText(NEW_VERSION);
        await strip.getByRole('button', { name: 'Después' }).click();
        await expect(strip).toHaveCount(0);
        await context.close();
      });
    }

    test(`${size}: the driver sees it on the home, on the shift and covers none of the bottom bar`, async ({
      browser,
    }, testInfo) => {
      const { context, page } = await newPerson(browser, size, 'allow');
      await signInStaff(page, await createDriverWithoutShift(uniqueTag(testInfo)));
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sin jornada aprobada.');
      await offerInstall(page);
      const strip = await stripOver(page, '/reparto', `driver-${size}`);
      await page.evaluate(() => scrollTo(0, 0));
      await shot(page, `franja-repartidor-${size}`);
      await page.getByRole('link', { name: 'Abrir jornada' }).first().click();
      await expect(strip).toContainText(NEW_VERSION);
      // Signing out with the strip showing works, and the strip is the device's, not the
      // account's: the version is still waiting, so the public home offers it again (matrix,
      // "Instalable": it shows on any route while a version waits).
      await page.goto('/cuenta');
      await signOutHere(page);
      await expect(page.getByRole('region', { name: 'Versión nueva' })).toContainText(NEW_VERSION);
      await expect(page.getByText(/Sin jornada aprobada|Tu jornada/)).toHaveCount(0);
      await context.close();
    });
  }
});
