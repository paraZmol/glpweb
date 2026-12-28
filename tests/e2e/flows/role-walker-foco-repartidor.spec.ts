// role-walker: walk of fase-4/foco-repartidor. What the walk found and is still open is
// `test.fail`. Each actor opens its own device: it runs once, under the desktop project.
// EVERYTHING IS INVENTED.
import { expect, type Page } from '@playwright/test';
import { DESKTOP, PHONE, runOncePerActorDevices, test } from '../support/actors';
import { placePin } from '../support/central-pin';
import { isInPlainView } from '../support/in-plain-view';
import { stubMapServices } from '../support/order-fixtures';
import { approveShiftOf, ownShop } from '../support/own-shop-orders';
import { signInAs } from '../support/sign-in';
import { tabTo } from '../support/tab-to';

test.skip(
  process.env.E2E_EMULATORS !== 'true' || process.env.E2E_ORDERS === 'closed',
  'Needs the seeded emulators with ordering open: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();

/** Whether the page has not scrolled over a few frames. */
const isScrollStill = (page: Page) =>
  page.evaluate(async () => {
    const before = window.scrollY;
    for (let frame = 0; frame < 5; frame += 1) {
      await new Promise((done) => requestAnimationFrame(done));
    }
    return window.scrollY === before;
  });

// Open (BAJO): on the desktop the toast sits over the bottom of the left column. The room the
// page keeps free only helps what can still be scrolled up: the last controls of the page cannot,
// so "Pausar jornada" is reached with Tab while the toast lies over it, until the toast leaves.
test('1440×900: what Tab reaches at the end of the page is not under the toast of the step', async ({
  actors,
}, testInfo) => {
  test.setTimeout(120_000);
  const shop = await ownShop(testInfo);
  await approveShiftOf(shop, 'uno');
  const office = await actors.open(PHONE);
  await stubMapServices(office.page);
  await signInAs(office.page, shop.person('central'), '/central');
  await office.page.goto('/central/pedidos');
  await office.page.getByRole('button', { name: 'Pedido por teléfono', exact: true }).click();
  await office.page.getByLabel('Nombre de quien llama').fill('Z. Persona');
  await office.page.getByLabel('Celular').fill('900000086');
  await office.page.getByLabel(/^Dirección/).fill('Av. Inventada 123');
  await placePin(office.page, `${shop.plant.latitude}, ${shop.plant.longitude}`);
  await office.page.getByRole('button', { name: /^Agregar Balón/ }).click();
  await office.page.getByLabel('Ya le avisé a la persona que sus datos se anotan.').check();
  await office.page.getByRole('button', { name: 'Registrar pedido' }).click();
  await expect(office.page.getByRole('heading', { level: 2, name: /^Pedido #/ })).toBeVisible();

  const { page } = await actors.open(DESKTOP);
  await stubMapServices(page);
  await signInAs(page, shop.person('uno'), '/reparto');
  await page.getByRole('button', { name: /^Aceptar este pedido/ }).click();
  await page.getByRole('button', { name: 'Voy en camino' }).click();
  await page.getByRole('button', { name: 'Llegué' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator(':focus')).toHaveText('Pedido · Llegaste');
  const toast = page.locator('[data-sonner-toast]', { hasText: 'Avisamos que llegaste.' });
  await expect(toast).toBeVisible();

  const pause = page.getByRole('button', { name: 'Pausar jornada' });
  await tabTo(page, pause);
  await expect.poll(() => isScrollStill(page)).toBe(true);
  await expect(toast).toBeVisible();
  // Only this check is the known gap: a setup that breaks still fails the test.
  test.fail(true, 'the toast lies over the last controls of the page: no room left to scroll');
  expect(await isInPlainView(pause)).toBe(true);
});
