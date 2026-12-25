// Quality (testing-strategy §7, perf-a11y-auditor): the two forms of phase 4 that are used under
// pressure are completed with the keyboard alone: the phone order of the central and the
// payment of the driver. The focus only moves forward with Tab, reaches each field in the order a
// person fills it in, always shows a ring, and the last Enter finishes the work. The map is
// stubbed; its pin is given by the typed coordinates, the way a keyboard does it.
import { expect, type Locator } from '@playwright/test';
import { backdateArrivalAsAdmin } from '../../support/emulator';
import { runOncePerActorDevices, test } from '../support/actors';
import { readDocument, findDocumentId } from '../support/emulator-admin';
import { driverWorld } from '../support/driver-world';
import { isInPlainView } from '../support/in-plain-view';
import { NORTE, stubMapServices } from '../support/order-fixtures';
import { comesAfter, tabTo } from '../support/tab-to';

test.skip(
  process.env.E2E_EMULATORS !== 'true' || process.env.E2E_ORDERS === 'closed',
  'Needs the seeded emulators with ordering open: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();
test.slow();

const INFORMED = 'Ya le avisé a la persona que sus datos se anotan.';

test('the phone order is completed with the keyboard alone, in the order of the form', async ({
  actors,
}, testInfo) => {
  const caller = `Z. Teclado ${testInfo.testId.slice(0, 6)}`;
  const { page } = await actors.openSeed('dispatcherA');
  await stubMapServices(page);
  await page.goto('/central/pedidos');
  const openForm = page.getByRole('button', { name: 'Pedido por teléfono' });
  await expect(openForm).toBeVisible();
  await tabTo(page, openForm);
  await page.keyboard.press('Enter');
  // The call is on: the keyboard starts at the name.
  const name = page.getByLabel('Nombre de quien llama');
  await expect(name).toBeFocused();
  await page.keyboard.type(caller);

  const fields: Locator[] = [
    page.getByLabel('Celular'),
    page.getByLabel('Dirección', { exact: true }),
    page.getByLabel('Referencia (opcional)'),
  ];
  const typed = ['900 000 072', 'Calle Teclado 45', 'Frente al parque'];
  let previous = name;
  for (const [index, field] of fields.entries()) {
    await tabTo(page, field);
    expect(await comesAfter(previous, field), 'the next field follows the previous one').toBe(true);
    await page.keyboard.type(typed[index]!);
    previous = field;
  }

  const informed = page.getByLabel(INFORMED);
  await tabTo(page, informed);
  await page.keyboard.press('Space');
  await expect(informed).toBeChecked();

  await tabTo(page, page.getByRole('button', { name: 'Tengo las coordenadas' }));
  await page.keyboard.press('Enter');
  await tabTo(page, page.getByLabel('Coordenadas del punto'));
  await page.keyboard.type('-12.0464, -77.0428');
  await tabTo(page, page.getByRole('button', { name: 'Ir a estas coordenadas' }));
  await page.keyboard.press('Enter');
  await expect(page.getByText(/^Coordenadas: /)).toBeVisible();

  const add = page.getByRole('button', { name: 'Agregar Balón 10 kg Marca Uno, recarga' });
  await tabTo(page, add);
  await page.keyboard.press('Enter');
  const oneMore = page
    .getByRole('group', { name: 'Balón 10 kg Marca Uno, recarga' })
    .getByRole('button', { name: 'Agregar uno' });
  await tabTo(page, oneMore);
  await page.keyboard.press('Enter');
  await expect(page.getByText('S/ 96.00').last()).toBeVisible();

  const submit = page.getByRole('button', { name: 'Registrar pedido' });
  await tabTo(page, submit);
  await page.keyboard.press('Enter');
  await expect(page.getByText(/^Registraste el pedido #/)).toBeVisible();
  const id = await findDocumentId(`distributors/${NORTE.id}/orderContacts`, 'customerName', caller);
  expect(id).not.toBeNull();
  expect(await readDocument(`distributors/${NORTE.id}/orders/${id}`)).toMatchObject({
    origin: 'phone',
    totalCents: 9600,
  });
});

test('the driver collects in cash and delivers with the keyboard alone', async ({
  actors,
}, testInfo) => {
  const { driver, actions, orderId } = await driverWorld(actors, testInfo);
  const page = driver.page;
  expect(await actions.accept(orderId)).toMatchObject({ ok: true });
  expect(await actions.start(orderId)).toMatchObject({ ok: true });
  expect(await actions.arrive(orderId)).toMatchObject({ ok: true });
  await expect(page.getByText('Pedido · Llegaste', { exact: true })).toBeVisible();
  // PLAN 5.4: "Entregado" waits 30 s after arriving; the countdown has its own test.
  await backdateArrivalAsAdmin(NORTE.id, orderId);

  const deliver = page.getByRole('button', { name: 'Entregado · S/ 48.00' });
  await expect(deliver).toBeDisabled();
  const cash = page.getByRole('radio', { name: 'Efectivo' });
  await tabTo(page, cash);
  await page.keyboard.press('Space');
  await expect(cash).toBeChecked();
  const exact = page.getByRole('button', { name: 'Justo' });
  await tabTo(page, exact);
  expect(await comesAfter(cash, exact), 'the amount comes after the way of paying').toBe(true);
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('¿Con cuánto pagó?')).toHaveValue('48.00');
  await tabTo(page, deliver);
  await page.keyboard.press('Enter');
  await expect(page.getByText('Pedido · Llegaste', { exact: true })).toHaveCount(0);
  expect(await readDocument(`distributors/${NORTE.id}/orders/${orderId}`)).toMatchObject({
    status: 'delivered',
    payment: { method: 'cash', amountCents: 4800, paidWithCents: 4800, changeCents: 0 },
  });
  expect(driver.errors).toEqual([]);
});

// ux-reviewer 2026-12-25: on a small phone the cash shortcuts reached with Tab stop above the bar
// of "Entregado" pinned over the bottom bar, not under it (WCAG 2.4.11).
test('the cash shortcuts reached with Tab are above the pinned "Entregado" at 360×640', async ({
  actors,
}, testInfo) => {
  const { driver, actions, orderId } = await driverWorld(actors, testInfo);
  const page = driver.page;
  await page.setViewportSize({ width: 360, height: 640 });
  expect(await actions.accept(orderId)).toMatchObject({ ok: true });
  expect(await actions.start(orderId)).toMatchObject({ ok: true });
  expect(await actions.arrive(orderId)).toMatchObject({ ok: true });
  await expect(page.getByText('Pedido · Llegaste', { exact: true })).toBeVisible();
  const cash = page.getByRole('radio', { name: 'Efectivo' });
  await tabTo(page, cash);
  await page.keyboard.press('Space');
  for (const name of ['Justo', 'S/ 50.00', 'S/ 100.00', 'S/ 200.00']) {
    const shortcut = page.getByRole('button', { name, exact: true });
    await tabTo(page, shortcut);
    await expect.poll(() => isInPlainView(shortcut), { message: name }).toBe(true);
  }
  expect(driver.errors).toEqual([]);
});
