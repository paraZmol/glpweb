// PLAN §11 2026-12-30 (step 7.1): "Instalar" on the public pages. Chromium hands the page a
// `beforeinstallprompt` event when it can be installed and `appinstalled` once it is; headless
// never fires them, so the test does. Runs at 390 px and 1440 px (both projects), no emulators.
import { expect, type Page, test } from '@playwright/test';
import { dismissStorageNotice } from './support/storage-notice';

const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

/** What Chromium hands the page when it can be installed; its dialog leaves a mark on the body. */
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

const headerButton = (page: Page) =>
  page.getByRole('banner').getByRole('button', { name: 'Instalar Hornilla' });
const homeCard = (page: Page) => page.getByRole('region', { name: 'Instala Hornilla.' });

async function openHome(page: Page) {
  await dismissStorageNotice(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Pide tu gas');
}

test('offers nothing until the browser can install it', async ({ page }) => {
  await openHome(page);
  await expect(page.getByRole('banner').getByRole('link', { name: 'Ingresar' })).toBeVisible();
  await expect(headerButton(page)).toHaveCount(0);
  await expect(homeCard(page)).toHaveCount(0);
});

test('the header and the home offer to install, and both leave once it is installed', async ({
  page,
}) => {
  await openHome(page);
  await offerInstall(page);
  await expect(headerButton(page)).toBeVisible();
  await expect(homeCard(page)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await headerButton(page).click();
  await expect(page.locator('body')).toHaveAttribute('data-install-asked', 'yes');

  await offerInstall(page);
  await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
  await expect(headerButton(page)).toHaveCount(0);
  await expect(homeCard(page)).toHaveCount(0);
  // Without a reload, on another public page too.
  await page.getByRole('contentinfo').getByRole('link', { name: 'Para distribuidoras' }).click();
  await expect(page).toHaveURL(/\/para-distribuidoras$/);
  await expect(headerButton(page)).toHaveCount(0);
});

test('"Ahora no" closes the home card for good; the header button stays', async ({ page }) => {
  await openHome(page);
  await offerInstall(page);
  await homeCard(page).getByRole('button', { name: 'Instalar' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-install-asked', 'yes');

  await offerInstall(page);
  await homeCard(page).getByRole('button', { name: 'Ahora no' }).click();
  await expect(homeCard(page)).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Pide tu gas');
  await offerInstall(page);
  await expect(headerButton(page)).toBeVisible();
  await expect(homeCard(page)).toHaveCount(0);
});

test('inside the installed app there is nothing to install', async ({ page }) => {
  // What an installed app answers (Playwright cannot set this media feature).
  await page.addInitScript(() => {
    const original = window.matchMedia.bind(window);
    window.matchMedia = (query: string) =>
      query.includes('display-mode: standalone')
        ? new Proxy(original('all'), {
            get: (target, key) => {
              if (key === 'matches') return true;
              const value = Reflect.get(target, key, target);
              return typeof value === 'function' ? value.bind(target) : value;
            },
          })
        : original(query);
  });
  await openHome(page);
  await offerInstall(page);
  await expect(page.getByRole('banner').getByRole('link', { name: 'Ingresar' })).toBeVisible();
  await expect(headerButton(page)).toHaveCount(0);
  await expect(homeCard(page)).toHaveCount(0);
});

test.describe('on an iPhone', () => {
  test.use({ userAgent: IPHONE_SAFARI });

  test('the public pages keep out of the way: the Share steps live in the account', async ({
    page,
  }) => {
    await openHome(page);
    await expect(page.getByRole('banner').getByRole('link', { name: 'Ingresar' })).toBeVisible();
    await expect(headerButton(page)).toHaveCount(0);
    await expect(homeCard(page)).toHaveCount(0);
    await expect(page.getByText('Agregar a inicio')).toHaveCount(0);
  });
});
