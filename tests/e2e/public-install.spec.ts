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

/**
 * An offer whose dialog stays open until the test answers it, like a person reading Chrome's
 * window: `answerInstall` resolves it.
 */
async function offerInstallAndWait(page: Page) {
  await page.evaluate(() => {
    const offer = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt: () => Promise.resolve(),
      userChoice: new Promise((resolve) => {
        Object.assign(window, { answerInstall: resolve });
      }),
    });
    window.dispatchEvent(offer);
  });
}

async function answerInstall(page: Page, outcome: 'accepted' | 'dismissed') {
  await page.evaluate((value) => {
    (window as unknown as { answerInstall: (choice: object) => void }).answerInstall({
      outcome: value,
    });
  }, outcome);
}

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

test('the card stays while the dialog is open and says it was installed', async ({ page }) => {
  await openHome(page);
  await offerInstallAndWait(page);
  await homeCard(page).getByRole('button', { name: 'Instalar' }).click();
  const status = homeCard(page).getByRole('status');
  await expect(status).toContainText('En la ventana que apareció, toca «Instalar».');
  await expect(homeCard(page).getByRole('button', { name: 'Abriendo…' })).toBeVisible();

  await answerInstall(page, 'accepted');
  await expect(status).toContainText('Listo.');
  await expect(status).toContainText('Busca el ícono de Hornilla entre tus aplicaciones.');
  const understood = homeCard(page).getByRole('button', { name: 'Entendido' });
  await expect(understood).toBeFocused();
  await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
  await expect(headerButton(page)).toHaveCount(0);
  await expect(status).toContainText('Listo.');

  await understood.click();
  await expect(homeCard(page)).toHaveCount(0);
  await expect(page.getByRole('link', { name: /Quiero pedir gas/ })).toBeFocused();
});

test('a "no" in the dialog says so and offers to try again after a reload', async ({ page }) => {
  await openHome(page);
  await offerInstallAndWait(page);
  await homeCard(page).getByRole('button', { name: 'Instalar' }).click();
  await answerInstall(page, 'dismissed');
  const status = homeCard(page).getByRole('status');
  await expect(status).toContainText('No se instaló.');
  await expect(status).toContainText('Para intentarlo otra vez, vuelve a cargar la página.');
  await expect(homeCard(page).getByRole('button', { name: 'Ahora no' })).toBeVisible();

  await homeCard(page).getByRole('button', { name: 'Cargar de nuevo' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Pide tu gas');
  await expect(homeCard(page)).toHaveCount(0);
  // Nothing was saved: the browser offers again and so does the card.
  await offerInstall(page);
  await expect(homeCard(page).getByRole('status')).toContainText('Instala Hornilla.');
});

test('closing the card hands the focus to the header button, never to the page', async ({
  page,
}) => {
  await openHome(page);
  await offerInstall(page);
  await homeCard(page).getByRole('button', { name: 'Ahora no' }).click();
  await expect(homeCard(page)).toHaveCount(0);
  await expect(headerButton(page)).toBeFocused();
});

test('the header says "Instalar" in words', async ({ page }) => {
  await openHome(page);
  await offerInstall(page);
  await expect(headerButton(page)).toHaveText('Instalar');
  expect((await headerButton(page).boundingBox())!.height).toBeGreaterThanOrEqual(40);
});

test.describe('the phone menu', () => {
  test('carries "Instalar Hornilla" in words only while it can be installed', async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'movil', 'phone menu');
    await openHome(page);
    const panel = page.locator('#menu-publico');
    await page.getByRole('button', { name: 'Abrir menú' }).click();
    await expect(panel.getByRole('button', { name: 'Instalar Hornilla' })).toHaveCount(0);
    await page.keyboard.press('Escape');

    await offerInstall(page);
    await page.getByRole('button', { name: 'Abrir menú' }).click();
    await panel.getByRole('button', { name: 'Instalar Hornilla' }).click();
    await expect(page.locator('body')).toHaveAttribute('data-install-asked', 'yes');
    await expect(panel).toHaveCount(0);
  });
});
