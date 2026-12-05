// Quality (testing-strategy §7): axe on every screen of the driver (PLAN 4.5, 5.1), at 390 and
// 1440 px, light and dark, in each state: waiting for approval, no shift, the form, the orders to
// take and the order in hand at each step. Any WCAG 2.2 A/AA or best-practice violation fails.
import { AxeBuilder } from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import { type Actors, DESKTOP, PHONE, runOncePerActorDevices, test } from '../support/actors';
import { driverWorld } from '../support/driver-world';
import { uniqueTag } from '../support/emulator-admin';
import { createDriverWithoutShift, signInStaff } from '../support/staff-actions';

test.skip(
  process.env.E2E_EMULATORS !== 'true' || process.env.E2E_ORDERS === 'closed',
  'Needs the seeded emulators with ordering open: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();
test.slow();

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];
const LOOKS = [
  { name: 'phone, light', size: PHONE.viewport, scheme: 'light' },
  { name: 'phone, dark', size: PHONE.viewport, scheme: 'dark' },
  { name: 'desktop, light', size: DESKTOP.viewport, scheme: 'light' },
  { name: 'desktop, dark', size: DESKTOP.viewport, scheme: 'dark' },
] as const;

/** The screen on show, at every size and scheme. */
async function expectNoViolationsEverywhere(page: Page) {
  for (const { name, size, scheme } of LOOKS) {
    await page.setViewportSize(size);
    await page.emulateMedia({ colorScheme: scheme });
    // The navigation recolours itself with a transition: measure it once it has settled.
    await page.waitForTimeout(600);
    const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    expect(
      violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target).join(' | ')}`),
      `axe violations, ${name}`,
    ).toEqual([]);
  }
}

const open = async (actors: Actors, key: 'driverA' | 'driverB') =>
  (await actors.openSeed(key)).page;

test('the waiting shift and the order in hand of the seed', async ({ actors }) => {
  const waiting = await open(actors, 'driverB');
  await expect(waiting.getByText('Tu jornada espera aprobación.')).toBeVisible();
  await expectNoViolationsEverywhere(waiting);
  await waiting.goto('/reparto/jornada');
  await expect(waiting.getByRole('heading', { name: 'Tu jornada.' })).toBeVisible();
  await expect(waiting.getByText('Esperando que la central apruebe tu salida.')).toBeVisible();
  await expectNoViolationsEverywhere(waiting);

  const carrying = await open(actors, 'driverA');
  await expect(carrying.getByText(/^Pedido · /)).toBeVisible();
  await expect(carrying.getByRole('link', { name: /Cómo llegar/ })).toBeVisible();
  await expectNoViolationsEverywhere(carrying);
  await carrying.goto('/reparto/jornada');
  await expect(carrying.getByText('Carga aprobada')).toBeVisible();
  await expectNoViolationsEverywhere(carrying);
});

test('no shift, the form to open one, with its errors', async ({ actors }, testInfo) => {
  const account = await createDriverWithoutShift(uniqueTag(testInfo));
  const driver = await actors.open(PHONE);
  await signInStaff(driver.page, account);
  const page = driver.page;
  await expect(page.getByRole('heading', { name: 'Sin jornada aprobada.' })).toBeVisible();
  await expectNoViolationsEverywhere(page);
  await page.goto('/reparto/jornada');
  await expect(page.getByRole('radio', { name: /Moto roja/ })).toBeVisible();
  await expectNoViolationsEverywhere(page);
  await page.getByRole('button', { name: 'Pedir salida' }).click();
  await expect(page.getByText('Elige el vehículo con el que sales.')).toBeVisible();
  await expectNoViolationsEverywhere(page);
});

test('the orders to take and the order in hand at every step', async ({ actors }, testInfo) => {
  const { driver, actions, orderId } = await driverWorld(actors, testInfo);
  const page = driver.page;
  await page.getByRole('button', { name: 'Actualizar' }).click();
  await expect(page.getByRole('region', { name: 'Pedidos por tomar' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Aceptar/ }).first()).toBeVisible();
  await expectNoViolationsEverywhere(page);

  expect(await actions.accept(orderId)).toMatchObject({ ok: true });
  await page.reload();
  await expect(page.getByText('Pedido · Por salir', { exact: true })).toBeVisible();
  await expectNoViolationsEverywhere(page);
  expect(await actions.start(orderId)).toMatchObject({ ok: true });
  await page.reload();
  await expect(page.getByText('Pedido · En camino', { exact: true })).toBeVisible();
  await expectNoViolationsEverywhere(page);
  expect(await actions.arrive(orderId)).toMatchObject({ ok: true });
  await page.reload();
  await expect(page.getByText('Pedido · Llegaste', { exact: true })).toBeVisible();
  await page.getByRole('radio', { name: 'Efectivo' }).click();
  await expect(page.getByLabel('¿Con cuánto pagó?')).toBeVisible();
  await expectNoViolationsEverywhere(page);
});
