import { randomUUID } from 'node:crypto';
import { AxeBuilder } from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import { SEED_USERS } from '../../seed/data';
import { PHONE, runOncePerActorDevices, test } from '../support/actors';
import { placePin } from '../support/central-pin';
import { ORDER_BUTTON, sendOrder, signInNewCustomer } from '../support/customer-order';
import { readDocument } from '../support/emulator-admin';
import { NORTE, NORTE_PATH, stubMapServices } from '../support/order-fixtures';
import { signInAs } from '../support/sign-in';
import { createTestDriver } from '../support/staff-actions';

test.skip(
  process.env.E2E_EMULATORS !== 'true' || process.env.E2E_ORDERS === 'closed',
  'Needs the seeded emulators with ordering open: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();
test.slow();

// PLAN 4.4, 4.5 (user 2026-12-05): the central blocks accounts from an app order, its board and
// its shifts listen while the tab is visible, and a phone order is not lost by accident.

const ORDERS = '/central/pedidos';
const SHIFTS = '/central/jornadas';
const randomTag = () => randomUUID().replaceAll('-', '').slice(0, 8);
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const row = (page: Page, text: string) =>
  page.getByRole('button', { name: new RegExp(text) }).first();
const question = (page: Page, name: string | RegExp) => page.getByRole('group', { name });

async function noViolations(page: Page) {
  // A notice that comes or goes by itself, half faded, reads to axe as low contrast: a new order
  // of the shared seed shop can announce itself at any moment (CI, 2026-12-23 and 2026-12-26).
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 15_000 });
  const tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];
  const { violations } = await new AxeBuilder({ page }).withTags(tags).analyze();
  expect(
    violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target).join(' | ')}`),
  ).toEqual([]);
}

/** Makes the tab look hidden or visible to the app, as switching to another tab would. */
async function setVisibility(page: Page, state: 'hidden' | 'visible') {
  await page.evaluate((next) => {
    (window as unknown as { hornillaVisibility: string }).hornillaVisibility = next;
    document.dispatchEvent(new Event('visibilitychange'));
  }, state);
}

async function cancelOpenOrder(page: Page) {
  await button(page, 'Cancelar pedido').click();
  await page.getByRole('radio', { name: 'Pedido repetido' }).click();
  await button(page, 'Cancelar pedido').click();
  await question(page, /¿Cancelar este pedido\?/)
    .getByRole('button', { name: 'Cancelar pedido' })
    .click();
  await expect(page.getByText(/^Cancelaste #/)).toBeVisible();
}

test('the central blocks the account of an app order, the account is refused without being told why, and orders again once unblocked', async ({
  actors,
}, testInfo) => {
  const customer = await actors.open(PHONE);
  const account = await signInNewCustomer(customer.page, testInfo);
  await sendOrder(customer.page);
  const office = await actors.openSeed('dispatcherA');
  const { page } = office;
  await page.goto(ORDERS);

  // From the order: the question says what it does, the reason is optional and only for the team.
  await row(page, account.displayName).click();
  await button(page, 'Bloquear cuenta').click();
  const asking = question(page, '¿Bloquear esta cuenta?');
  await expect(asking).toContainText('Esta persona ya no podrá pedir desde la aplicación');
  await expect(asking).toContainText('No se le avisa del bloqueo');
  await asking.getByLabel(/Motivo \(opcional/).fill('Dos pedidos sin recibir');
  await noViolations(page);
  await asking.getByRole('button', { name: 'Bloquear cuenta' }).click();
  await expect(page.getByText('Cuenta bloqueada.')).toBeVisible();
  await expect(page.getByText('Cuenta bloqueada', { exact: true })).toBeVisible();
  await expect(button(page, 'Desbloquear')).toBeEnabled();
  expect(
    await readDocument(`distributors/${NORTE.id}/blockedCustomers/${account.uid}`),
  ).toMatchObject({ reason: 'Dos pedidos sin recibir' });
  await cancelOpenOrder(page);

  // The account is not told: its order simply could not be sent.
  await customer.page.goto(`${NORTE_PATH}/pedir?c=p00-refill-1`);
  await expect(customer.page.getByRole('radio', { name: /Casa/ })).toBeChecked();
  await customer.page.getByRole('button', { name: ORDER_BUTTON, exact: true }).click();
  await expect(customer.page.getByText(/No pudimos enviar tu pedido/)).toBeVisible();
  await expect(customer.page.getByText(/bloque/i)).toHaveCount(0);
  await expect(customer.page.getByRole('link', { name: /Llamar al 900 000 011/ })).toHaveAttribute(
    'href',
    'tel:+51900000011',
  );

  // The list of blocked accounts: who, why, since when.
  await button(page, 'Bloqueadas').click();
  const listed = page.getByRole('listitem').filter({ hasText: account.displayName });
  await expect(listed).toContainText('Dos pedidos sin recibir');
  await expect(listed).toContainText('Bloqueada el');
  await noViolations(page);
  await listed.getByRole('button', { name: /^Desbloquear/ }).click();
  const unblock = question(page, '¿Desbloquear esta cuenta?');
  await expect(unblock).toContainText('Esta persona podrá volver a pedir desde la aplicación');
  await unblock.getByRole('button', { name: 'Desbloquear' }).click();
  await expect(page.getByText('Cuenta desbloqueada.')).toBeVisible();
  await expect(page.getByText('No hay cuentas bloqueadas.')).toBeVisible();

  // Unblocked, the same account orders again.
  await sendOrder(customer.page);
  expect([...customer.errors, ...office.errors]).toEqual([]);
});

// The seed distributor is shared: other specs may order there meanwhile, so the count may be more.
const NEW_ORDERS = /Hay \d+ pedidos? nuevos?\./;

test('the board shows a new order by itself, holds it behind a notice while another is open, and sleeps with the tab', async ({
  actors,
}, testInfo) => {
  const office = await actors.openSeed('dispatcherA');
  const { page } = office;
  await page.addInitScript(() => {
    (window as unknown as { hornillaVisibility: string }).hornillaVisibility = 'visible';
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => (window as unknown as { hornillaVisibility: string }).hornillaVisibility,
    });
  });
  await page.goto(ORDERS);
  await expect(page.getByRole('heading', { level: 2, name: 'Por asignar' })).toBeVisible();
  await expect(page.getByText(/^Actualizado /)).toBeVisible();

  // Nobody reloads: the order of the customer appears.
  const first = await actors.open(PHONE);
  const one = await signInNewCustomer(first.page, testInfo);
  await sendOrder(first.page);
  await expect(row(page, one.displayName)).toBeVisible();

  // Reading that order, another one arrives: a notice, and nothing moves under the cursor.
  await row(page, one.displayName).click();
  const second = await actors.open(PHONE);
  const two = await signInNewCustomer(second.page, testInfo);
  await sendOrder(second.page);
  await expect(page.getByText(NEW_ORDERS)).toBeVisible();
  await expect(page.getByRole('button', { name: new RegExp(two.displayName) })).toHaveCount(0);
  await button(page, 'Mostrar pedidos nuevos').click();
  await expect(row(page, two.displayName)).toBeVisible();

  // A tab that is not looked at listens to nothing: it learns of the order when it is back.
  await setVisibility(page, 'hidden');
  const third = await actors.open(PHONE);
  const three = await signInNewCustomer(third.page, testInfo);
  await sendOrder(third.page);
  await page.waitForTimeout(2_000);
  await expect(page.getByRole('button', { name: new RegExp(three.displayName) })).toHaveCount(0);
  await setVisibility(page, 'visible');
  // Order one is still open, so the newcomer waits behind the notice again.
  await expect(page.getByText(NEW_ORDERS)).toBeVisible();
  await button(page, 'Mostrar pedidos nuevos').click();
  await expect(row(page, three.displayName)).toBeVisible();
  expect([first, second, third].flatMap((phone) => phone.errors).concat(office.errors)).toEqual([]);
});

test('the shifts list shows a departure by itself', async ({ actors }) => {
  const central = await actors.openSeed('dispatcherA');
  const { page } = central;
  await page.goto(SHIFTS);
  await expect(page.getByRole('heading', { level: 1, name: 'Jornadas.' })).toBeVisible();
  await expect(page.getByText(/^Actualizado /)).toBeVisible();

  const driver = await createTestDriver(`${randomTag()}-live`);
  await expect(page.getByText(driver.account.displayName).first()).toBeVisible();
  expect(central.errors).toEqual([]);
});

test('a phone order is not lost: it asks before discarding, also on the way back, and "Descartar" ends it', async ({
  actors,
}) => {
  const office = await actors.openSeed('dispatcherA');
  const { page } = office;
  await stubMapServices(page);
  await page.goto(ORDERS);
  await expect(page.getByRole('heading', { level: 2, name: 'Por asignar' })).toBeVisible();
  await button(page, 'Pedido por teléfono').click();
  await page.getByLabel('Nombre de quien llama').fill('Z. Borrador');
  await placePin(page);

  // Opening another order with something typed asks first; going on keeps what was typed.
  await page
    .getByRole('list')
    .getByRole('button', { name: /#[A-Z0-9]{4}/ })
    .first()
    .click();
  const asking = question(page, '¿Descartar este pedido?');
  await expect(asking).toBeVisible();
  await noViolations(page);
  await asking.getByRole('button', { name: 'Seguir con el pedido' }).click();
  // The question goes once answered (on a slow device it takes a moment to leave the screen).
  await expect(asking).toBeHidden();
  await expect(page.getByLabel('Nombre de quien llama')).toHaveValue('Z. Borrador');
  await expect(page.getByText(/^Coordenadas: /)).toBeVisible();

  // The back of the browser asks too.
  await page.goBack();
  await expect(asking).toBeVisible();
  await asking.getByRole('button', { name: 'Seguir con el pedido' }).click();
  await expect(asking).toBeHidden();
  await expect(page.getByLabel('Nombre de quien llama')).toHaveValue('Z. Borrador');

  // "Descartar" asks, and once confirmed the next phone order starts empty.
  await button(page, 'Descartar').click();
  await asking.getByRole('button', { name: 'Descartar' }).click();
  await expect(page.getByLabel('Nombre de quien llama')).toHaveCount(0);
  await button(page, 'Pedido por teléfono').click();
  await expect(page.getByLabel('Nombre de quien llama')).toHaveValue('');
  // Nothing typed: it closes without asking.
  await button(page, 'Descartar').click();
  await expect(page.getByLabel('Nombre de quien llama')).toHaveCount(0);
  expect(office.errors).toEqual([]);
});

test('on a phone the actions come before the log and the way back is a finger wide', async ({
  actors,
}) => {
  const central = await actors.open(PHONE);
  const { page } = central;
  await signInAs(page, SEED_USERS.dispatcherA, '/central');
  await page.goto(ORDERS);
  await page
    .getByRole('list')
    .getByRole('button', { name: /#[A-Z0-9]{4}/ })
    .first()
    .click();
  await expect(page.getByRole('heading', { level: 2, name: /^Pedido #/ })).toBeVisible();
  const action = await button(page, /Asignar repartidor|Pasar a otra persona/).boundingBox();
  const log = await page.getByRole('heading', { name: 'Bitácora' }).boundingBox();
  expect(action!.y).toBeLessThan(log!.y);
  const back = await button(page, 'Volver al tablero').boundingBox();
  expect(back!.height).toBeGreaterThanOrEqual(44);
  expect(central.errors).toEqual([]);
});
