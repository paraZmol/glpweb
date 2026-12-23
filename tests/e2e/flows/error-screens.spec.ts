// PLAN 4.7: the error screens of Hornilla. Each one is seen in a browser, light and dark, with
// its words, its ways on and axe. The 403 in the middle of each area is also covered by
// area-isolation.spec.ts; here are the whole-screen failures and the 404.
import { AxeBuilder } from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import { type Device, DESKTOP, PHONE, test } from '../support/actors';
import { answerAsRemovedByDeploy } from '../support/removed-by-deploy';
import { signInAsSeedUser } from '../support/sign-in';
import { dismissStorageNotice } from '../support/storage-notice';

test.skip(
  process.env.E2E_EMULATORS !== 'true',
  'Needs the seeded emulators: run with E2E_EMULATORS=true',
);

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];
const SCHEMES = ['light', 'dark'] as const;
const UPDATE_MARK = 'hornilla:update-tried';

const heading = (page: Page) => page.getByRole('heading', { level: 1 });

async function expectNoViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  expect(
    violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target).join(' | ')}`),
    'axe violations',
  ).toEqual([]);
}

// ux-reviewer, 2026-12-23: what the person sees while the failed part is checked, and after
// pressing "Reintentar" on a screen that says it may be the signal or a new version.
test('a failed part is checked with words on screen, and "Reintentar" says it is retrying without promising an update', async ({
  page,
}) => {
  await dismissStorageNotice(page);
  await page.goto('/');
  await expect(heading(page)).toContainText('Pide tu gas');
  // The part does not arrive, and asking for it again is never answered (the app's own limit ends it).
  await page.route(/\/assets\/.*\.js$/, async (route) => {
    if (route.request().resourceType() !== 'fetch') await route.abort();
  });

  await page.getByRole('link', { name: 'Ingresar' }).first().click();

  await expect(page.getByText('Revisando qué pasó…')).toBeVisible();
  await expect(heading(page)).toHaveText('No pudimos abrir esta pantalla.');
  await expect(heading(page)).toBeFocused();

  await page.unroute(/\/assets\/.*\.js$/);
  // The reload takes the page away at once: what the button said is noted where it survives it.
  await page.evaluate(() => {
    const button = [...document.querySelectorAll('button')].find(
      (b) => b.innerText.trim() === 'Reintentar',
    );
    new MutationObserver(() => {
      if (button?.getAttribute('aria-busy') === 'true' && button.checkVisibility())
        sessionStorage.setItem('e2e:retrying', button.innerText.trim());
    }).observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      characterData: true,
    });
  });
  await page.getByRole('button', { name: 'Reintentar' }).click();

  await expect(page).toHaveURL(/\/ingresar$/);
  await expect(page.getByRole('button', { name: /Google/ })).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem('e2e:retrying'))).toBe('Reintentando…');
  expect(await page.evaluate((key) => sessionStorage.getItem(key), UPDATE_MARK)).toBeNull();
});

for (const scheme of SCHEMES) {
  test.describe(`error screens, ${scheme}`, () => {
    test.use({ colorScheme: scheme });

    test.beforeEach(async ({ page }) => {
      await dismissStorageNotice(page);
    });

    test('an invented address is a 404 with the ways on', async ({ page }) => {
      await page.goto('/esta-direccion-no-existe');

      await expect(heading(page)).toHaveText('Esta página no existe.');
      await expect(page.getByText('Error 404')).toBeVisible();
      await expect(page.getByRole('link', { name: 'Ir al inicio' })).toBeVisible();
      await expectNoViolations(page);
    });

    test('a failure of the app is a 500 that never shows the technical message', async ({
      page,
    }) => {
      await page.goto('/__e2e/fallo/servidor');

      await expect(heading(page)).toHaveText('Algo falló.');
      await expect(heading(page)).toBeFocused();
      await expect(page.getByText('Error 500')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Reintentar' })).toBeVisible();
      await expect(page.locator('body')).not.toContainText(/technical detail|hornilla-e2e/);
      await expectNoViolations(page);

      await page.getByRole('link', { name: 'Volver al inicio' }).click();
      await expect(page).toHaveURL(/\/$/);
      await expect(heading(page)).toContainText('Pide tu gas');
    });

    test('a spent quota is a busy service that asks to wait', async ({ page }) => {
      await page.goto('/__e2e/fallo/ocupado');

      await expect(heading(page)).toHaveText('Hornilla está muy ocupado ahora.');
      await expect(page.getByText('Vuelve a intentar en unos minutos.')).toBeVisible();
      await expectNoViolations(page);
    });

    test('a part of the app that no longer downloads says there is a new version', async ({
      page,
    }) => {
      await page.goto('/');
      await expect(heading(page)).toContainText('Pide tu gas');
      let isBroken = true;
      await page.route(/\/assets\/.*\.js$/, (route) =>
        isBroken ? answerAsRemovedByDeploy(route) : route.continue(),
      );

      await page.getByRole('link', { name: 'Ingresar' }).first().click();

      await expect(heading(page)).toHaveText('Hay una versión nueva de Hornilla.');
      await expectNoViolations(page);
      expect(await page.evaluate((key) => sessionStorage.getItem(key), UPDATE_MARK)).toBeNull();

      isBroken = false;
      await page.getByRole('button', { name: 'Actualizar' }).click();

      await expect(page).toHaveURL(/\/ingresar$/);
      await expect(page.getByRole('button', { name: /Google/ })).toBeVisible();
      expect(await page.evaluate((key) => sessionStorage.getItem(key), UPDATE_MARK)).not.toBeNull();
    });

    test('a part that does not download without a connection says "Sin conexión"', async ({
      page,
      context,
    }) => {
      await page.goto('/');
      await expect(heading(page)).toContainText('Pide tu gas');
      await context.setOffline(true);

      await page.getByRole('link', { name: 'Ingresar' }).first().click();

      await expect(heading(page)).toHaveText('Sin conexión.');
      await expect(page.getByRole('button', { name: 'Reintentar' })).toBeVisible();
      // Nothing saved shows here: the strip that says so steps aside.
      await expect(page.getByText('Mostrando lo último que se guardó')).toBeHidden();
      await expectNoViolations(page);

      await context.setOffline(false);
      await page.getByRole('button', { name: 'Reintentar' }).click();
      await expect(page).toHaveURL(/\/ingresar$/);
      await expect(page.getByRole('button', { name: /Google/ })).toBeVisible();
    });
  });

  test.describe(`403, ${scheme}`, () => {
    const zones: [string, 'driverA' | 'customer', Device, string, string][] = [
      [
        '/central/pedidos',
        'driverA',
        PHONE,
        'Esta parte es para la central de la distribuidora.',
        '/reparto',
      ],
      [
        '/reparto',
        'customer',
        DESKTOP,
        'Esta parte es para el reparto de la distribuidora.',
        '/inicio',
      ],
    ];

    for (const [path, key, device, sentence, home] of zones) {
      test(`${key} typing ${path} reads for whom it is and goes home`, async ({ actors }) => {
        const { page } = await actors.open(Object.assign({}, device, { colorScheme: scheme }));
        await signInAsSeedUser(page, key);

        await page.goto(path);

        await expect(heading(page)).toHaveText('Esta parte no es para tu cuenta.');
        await expect(page.getByText(sentence)).toBeVisible();
        await expect(page.getByText('Error 403')).toBeVisible();
        await expectNoViolations(page);
        await page.getByRole('link', { name: 'Ir a mi inicio' }).click();
        await expect(page).toHaveURL(new RegExp(`${home}$`));
      });
    }
  });
}
