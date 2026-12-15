// Quality (testing-strategy §7, perf-a11y-auditor): automatic accessibility check with axe on
// every main screen, light and dark. Any WCAG 2.2 A/AA or best-practice violation fails the run,
// so a later change that hides a button name or loses contrast is caught in CI.
// Public pages and the plant need the seeded emulators; sign-in and legal pages do not.
import { AxeBuilder } from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';
import { SEED_ORDER_IDS, SEED_USERS } from '../../seed/data';
import { createTestAccount, uniqueTag } from '../support/emulator-admin';
import { NORTE_PATH, saveAddress } from '../support/order-fixtures';
import { signInAs } from '../support/sign-in';
import { dismissStorageNotice } from '../support/storage-notice';

const withEmulators = process.env.E2E_EMULATORS === 'true';
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];
const ordersClosed = process.env.E2E_ORDERS === 'closed';
const SCHEMES = ['light', 'dark'] as const;

const OPEN_SCREENS = ['/ingresar', '/terminos'] as const;
const SEEDED_PUBLIC_SCREENS = ['/', '/para-distribuidoras', '/d/gas-demo-norte'] as const;
const OFFICE_SCREENS = [
  '/central',
  '/central/pedidos',
  '/central/jornadas',
  '/central/catalogo',
  '/central/personal',
  '/central/stock',
  '/central/promociones',
  '/central/vehiculos',
] as const;

const LOADED_HEADING: Record<string, string> = {
  '/central/pedidos': 'Por asignar',
  '/central/jornadas': 'Por aprobar',
};

async function expectNoViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  expect(
    violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target).join(' | ')}`),
    'axe violations',
  ).toEqual([]);
}

for (const scheme of SCHEMES) {
  test.describe(`axe, ${scheme}`, () => {
    test.use({ colorScheme: scheme });

    for (const path of OPEN_SCREENS) {
      test(`${path} has no violations`, async ({ page }) => {
        await dismissStorageNotice(page);
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await expectNoViolations(page);
      });
    }

    test.describe('with the seeded emulators', () => {
      test.skip(!withEmulators, 'Needs the seeded emulators: run with E2E_EMULATORS=true');

      for (const path of SEEDED_PUBLIC_SCREENS) {
        test(`${path} has no violations`, async ({ page }) => {
          await dismissStorageNotice(page);
          await page.goto(path);
          await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
          await expectNoViolations(page);
        });
      }

      // PLAN 4.2 and 4.6: the order screens exist only while ordering is open.
      test.describe('ordering screens', () => {
        test.skip(ordersClosed, 'Ordering is closed in this build');

        test('the order form of a visitor has no violations', async ({ page }) => {
          await dismissStorageNotice(page);
          await page.goto(`${NORTE_PATH}/pedir?c=p00-refill-2.p00-full-1`);
          await expect(
            page.getByRole('heading', { level: 1, name: 'Haz tu pedido.' }),
          ).toBeVisible();
          await expect(page.getByRole('link', { name: 'Ingresar para pedir' })).toBeVisible();
          await expectNoViolations(page);
        });

        test('the order form of a customer with an address has no violations', async ({
          page,
        }, testInfo) => {
          await dismissStorageNotice(page);
          const account = await createTestAccount(uniqueTag(testInfo));
          await saveAddress(account);
          await signInAs(page, account, '/inicio');
          await page.goto(`${NORTE_PATH}/pedir?c=p00-refill-2.p00-full-1`);
          await expect(page.getByRole('radio', { name: /Casa/ })).toBeChecked();
          await expectNoViolations(page);
        });

        test('the list of orders and one order have no violations', async ({ page }) => {
          await dismissStorageNotice(page);
          await signInAs(page, SEED_USERS.customer, '/inicio');
          await page.goto('/pedidos?d=gas-demo-norte');
          await expect(page.getByRole('heading', { name: 'Pedidos anteriores' })).toBeVisible();
          await expectNoViolations(page);
          await page.goto(`/pedidos/${SEED_ORDER_IDS.deliveredA}?d=gas-demo-norte`);
          await expect(page.getByRole('heading', { level: 1, name: 'Entregado.' })).toBeVisible();
          await expectNoViolations(page);
        });
      });

      for (const path of OFFICE_SCREENS) {
        test(`${path} has no violations`, async ({ page }) => {
          await dismissStorageNotice(page);
          await signInAs(page, SEED_USERS.ownerA, '/central');
          await page.goto(path);
          await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
          // The lists of the central load after the first paint: look at them with their data.
          const loaded = LOADED_HEADING[path];
          if (loaded)
            await expect(page.getByRole('heading', { level: 2, name: loaded })).toBeVisible();
          await expectNoViolations(page);
        });
      }
    });
  });
}
