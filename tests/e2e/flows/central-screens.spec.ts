import { randomUUID } from 'node:crypto';
import { AxeBuilder } from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import { SEED_USERS } from '../../seed/data';
import { DESKTOP, PHONE, runOncePerActorDevices, test } from '../support/actors';
import { orderIdOf, sendOrder, signInNewCustomer } from '../support/customer-order';
import {
  createTestAccount,
  findDocumentId,
  readDocument,
  uniqueAutoId,
  writeDocument,
} from '../support/emulator-admin';
import { countFirestoreReads, untilListening } from '../support/firestore-reads';
import { NORTE, stubMapServices } from '../support/order-fixtures';
import { placePin } from '../support/central-pin';
import { plant } from '../support/plant-walk';
import { signInAs } from '../support/sign-in';
import { createTestDriver } from '../support/staff-actions';

test.skip(
  process.env.E2E_EMULATORS !== 'true' || process.env.E2E_ORDERS === 'closed',
  'Needs the seeded emulators with ordering open: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();
// Several people, each loading the app cold.
test.slow();

// PLAN 4.4, 4.5, 5.2: the screens of the central (`/central/pedidos`, `/central/jornadas`) with
// the real repositories, transactions and rules. Every test makes up the people and the orders
// it needs; the shifts are approved on a distributor of the test (the stock of seeded A is
// read by other specs).

const ORDERS = '/central/pedidos';
const SHIFTS = '/central/jornadas';
const randomTag = () => randomUUID().replaceAll('-', '').slice(0, 8);
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const heading = (page: Page, name: string | RegExp, level = 1) =>
  page.getByRole('heading', { level, name });
const row = (page: Page, text: string) =>
  page.getByRole('button', { name: new RegExp(text) }).first();

const INFORMED = 'Ya le avisé a la persona que sus datos se anotan.';
const INFORMED_ERROR = 'Marca que ya le avisaste a la persona antes de registrar.';

async function noViolations(page: Page) {
  const tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];
  const { violations } = await new AxeBuilder({ page }).withTags(tags).analyze();
  expect(
    violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target).join(' | ')}`),
  ).toEqual([]);
}

test('the central takes a phone order, gives it to a driver, passes it to another and cancels it with a reason', async ({
  actors,
}) => {
  const caller = `Z. Llamada ${randomTag()}`;
  // Its own street: other tests leave orders on the same board.
  const street = `Calle Falsa ${randomTag()}`;
  const first = await createTestDriver(`${randomTag()}-d1`);
  const second = await createTestDriver(`${randomTag()}-d2`);
  const office = await actors.openSeed('dispatcherA');
  const { page } = office;
  await stubMapServices(page);
  await page.goto(ORDERS);
  await expect(heading(page, 'Pedidos.')).toBeVisible();

  // The order of a call: name, mobile, address with its reference, and two refills.
  await button(page, 'Pedido por teléfono').click();
  await expect(heading(page, 'Pedido por teléfono', 2)).toBeVisible();
  await expect(page.getByLabel('Nombre de quien llama')).toBeFocused();
  await expect(button(page, 'Descartar')).toBeVisible();
  await button(page, 'Registrar pedido').click();
  await expect(page.getByText('Escribe el nombre de quien llama.')).toBeVisible();
  await expect(page.getByText('Agrega al menos un producto.')).toBeVisible();
  await expect(page.getByText(INFORMED_ERROR)).toBeVisible();
  await page.getByLabel('Nombre de quien llama').fill(caller);
  await page.getByLabel('Celular').fill('900 000 071');
  await page.getByLabel('Dirección', { exact: true }).fill(street);
  await page.getByLabel('Referencia (opcional)').fill('Frente al parque');
  await button(page, 'Agregar Balón 10 kg Marca Uno, recarga').click();
  await page
    .getByRole('group', { name: 'Balón 10 kg Marca Uno, recarga' })
    .getByRole('button', { name: 'Agregar uno' })
    .click();
  await expect(page.getByText('S/ 96.00').last()).toBeVisible();

  // Without the pin it does not go: the driver would be sent to the plant, and it says so.
  await button(page, 'Registrar pedido').click();
  await expect(page.getByText(/Marca dónde se entrega/)).toBeVisible();
  expect(
    await findDocumentId(`distributors/${NORTE.id}/orderContacts`, 'customerName', caller),
  ).toBeNull();
  await placePin(page);
  await expect(page.getByText(/Marca dónde se entrega/)).toHaveCount(0);
  // Without the box (the caller was warned) it does not go either, and says so in its field.
  await expect(page.getByLabel(INFORMED)).not.toBeChecked();
  await button(page, 'Registrar pedido').click();
  await expect(page.getByLabel(INFORMED)).toBeFocused();
  expect(
    await findDocumentId(`distributors/${NORTE.id}/orderContacts`, 'customerName', caller),
  ).toBeNull();
  await page.getByLabel(INFORMED).check();
  await expect(page.getByText(INFORMED_ERROR)).toHaveCount(0);
  await noViolations(page);
  await button(page, 'Registrar pedido').click();
  await expect(page.getByText(/^Registraste el pedido #/)).toBeVisible();
  await expect(heading(page, /^Pedido #/, 2)).toBeVisible();
  await expect(page.getByText(caller).first()).toBeVisible();
  // On its row of the board and in the detail.
  await expect(page.getByText(street)).toHaveCount(2);
  const orderId = (await findDocumentId(
    `distributors/${NORTE.id}/orderContacts`,
    'customerName',
    caller,
  ))!;
  expect(await readDocument(`distributors/${NORTE.id}/orders/${orderId}`)).toMatchObject({
    status: 'pending',
    origin: 'phone',
    totalCents: 9600,
  });

  // Gives it to the first driver: only the ones on an approved shift appear, and the seeded
  // driver that is busy is there, told apart and not choosable.
  await button(page, 'Asignar repartidor').click();
  await expect(page.getByText('Elige a quién asignar.')).toBeVisible();
  await expect(button(page, 'Asignar pedido')).toBeDisabled();
  // The ones that can take it come first; the busy one comes after, with its reason.
  const radios = page.getByRole('radio');
  await expect(radios.first()).toBeEnabled();
  await expect(radios.last()).toBeDisabled();
  const busy = radios.filter({ hasText: 'Con pedido' }).first();
  await expect(busy).toBeVisible();
  await expect(busy).toBeDisabled();
  await expect(page.getByText('No disponibles ahora')).toBeVisible();
  await expect(page.getByText(/Va con otro pedido/).first()).toBeVisible();
  await noViolations(page);
  await page.getByRole('radio', { name: new RegExp(first.account.displayName) }).click();
  await button(page, 'Asignar pedido').click();
  await expect(page.getByText('Asignaste el pedido.')).toBeVisible();
  await expect(page.getByText(`con ${first.account.displayName}`)).toBeVisible();
  expect(await readDocument(`distributors/${NORTE.id}/orders/${orderId}`)).toMatchObject({
    status: 'assigned',
    driverUid: first.account.uid,
    shiftId: first.shiftId,
  });

  // Passes it to the second: it needs a reason, and the first driver is not offered again.
  await button(page, 'Pasar a otra persona').click();
  await expect(page.getByText(`Se lo quitas a ${first.account.displayName}.`)).toBeVisible();
  await expect(
    page.getByRole('radio', { name: new RegExp(first.account.displayName) }),
  ).toHaveCount(0);
  await page.getByRole('radio', { name: new RegExp(second.account.displayName) }).click();
  await expect(button(page, 'Pasar el pedido')).toBeDisabled();
  await page.getByLabel('Por qué lo cambias').fill('Su moto se quedó sin gasolina');
  await button(page, 'Pasar el pedido').click();
  await expect(page.getByText('Pasaste el pedido a otra persona.')).toBeVisible();
  await expect(
    page.getByText(`Pasó de ${first.account.displayName} a ${second.account.displayName}`),
  ).toBeVisible();
  await expect(page.getByText('Nota: Su moto se quedó sin gasolina')).toBeVisible();
  expect(await readDocument(`distributors/${NORTE.id}/orders/${orderId}`)).toMatchObject({
    status: 'assigned',
    driverUid: second.account.uid,
    shiftId: second.shiftId,
  });

  // Cancels it: "Otro motivo" asks for the note, and the question comes before the change.
  await button(page, 'Cancelar pedido').click();
  await page.getByRole('radio', { name: 'Otro motivo' }).click();
  await expect(button(page, 'Cancelar pedido')).toBeDisabled();
  await page.getByLabel('Nota (obligatoria)').fill('Llamó para anularlo');
  await noViolations(page);
  await button(page, 'Cancelar pedido').click();
  const question = page.getByRole('group', { name: /¿Cancelar este pedido\?/ });
  await expect(question).toBeVisible();
  await question.getByRole('button', { name: 'Cancelar pedido' }).click();
  await expect(page.getByText(/^Cancelaste #/)).toBeVisible();
  expect(await readDocument(`distributors/${NORTE.id}/orders/${orderId}`)).toMatchObject({
    status: 'cancelled',
    cancellation: { reason: 'other' },
  });
  await expect(page.getByText('Este pedido ya no está en curso.')).toBeVisible();
  expect(office.errors).toEqual([]);

  // Another distributor sees none of it.
  const other = await actors.openSeed('ownerB');
  await other.page.goto(ORDERS);
  await expect(heading(other.page, 'Pedidos.')).toBeVisible();
  await expect(other.page.getByText(SEED_USERS.customer.displayName).first()).toBeVisible();
  await expect(other.page.getByText(caller)).toHaveCount(0);
  await expect(other.page.getByText(street)).toHaveCount(0);
  expect(other.errors).toEqual([]);
});

test('an order the customer made is cancelled by the central and the customer reads why', async ({
  actors,
}, testInfo) => {
  const customer = await actors.open(PHONE);
  const customerReads = await countFirestoreReads(customer.page);
  const account = await signInNewCustomer(customer.page, testInfo);
  const orderId = await sendOrder(customer.page);
  const office = await actors.openSeed('dispatcherA');
  const { page } = office;
  await page.goto(ORDERS);

  await row(page, account.displayName).click();
  await expect(heading(page, /^Pedido #/, 2)).toBeVisible();
  await expect(page.getByText(account.phone.replace(/(\d{3})(?=\d)/g, '$1 '))).toBeVisible();
  await button(page, 'Cancelar pedido').click();
  await page.getByRole('radio', { name: 'Sin stock' }).click();
  await button(page, 'Cancelar pedido').click();
  await untilListening(customerReads, `/orders/${orderId}`);
  await page
    .getByRole('group', { name: /¿Cancelar este pedido\?/ })
    .getByRole('button', { name: 'Cancelar pedido' })
    .click();
  await expect(page.getByText(/^Cancelaste #/)).toBeVisible();

  // The customer reads the reason of the central on its own order. The tracking follows the
  // order live and a final order has no "Actualizar" any more: the reason arrives by itself.
  await expect(
    customer.page.getByText(
      'Gas Demo Norte canceló tu pedido. Motivo: No tenía el producto disponible',
    ),
  ).toBeVisible();
  expect(await readDocument(`distributors/${NORTE.id}/orders/${orderId}`)).toMatchObject({
    status: 'cancelled',
    cancellation: { reason: 'outOfStock' },
  });
  expect(orderIdOf(customer.page)).toBe(orderId);
  expect([...customer.errors, ...office.errors]).toEqual([]);
});

test('a second central sees the order somebody else cancelled without reloading, and the notice says so', async ({
  actors,
}) => {
  const one = await actors.openSeed('dispatcherA');
  const two = await actors.openSeed('ownerA');
  await stubMapServices(one.page);
  const caller = `Z. Carrera ${randomTag()}`;
  await one.page.goto(ORDERS);
  await button(one.page, 'Pedido por teléfono').click();
  await one.page.getByLabel('Nombre de quien llama').fill(caller);
  await one.page.getByLabel('Celular').fill('900000072');
  await one.page.getByLabel('Dirección', { exact: true }).fill('Jr. Carrera 5');
  await placePin(one.page);
  await one.page.getByLabel(INFORMED).check();
  await button(one.page, 'Agregar Balón 10 kg Marca Uno, recarga').click();
  await button(one.page, 'Registrar pedido').click();
  await expect(heading(one.page, /^Pedido #/, 2)).toBeVisible();

  // The owner finds it without being told and cancels it.
  await two.page.goto(ORDERS);
  await row(two.page, caller).click();
  await button(two.page, 'Cancelar pedido').click();
  await two.page.getByRole('radio', { name: 'Pedido repetido' }).click();
  await button(two.page, 'Cancelar pedido').click();
  await two.page
    .getByRole('group', { name: /¿Cancelar este pedido\?/ })
    .getByRole('button', { name: 'Cancelar pedido' })
    .click();
  await expect(two.page.getByText(/^Cancelaste #/)).toBeVisible();

  // The dispatcher still had it open: the board listens, so it already knows.
  await expect(one.page.getByText('Este pedido ya no está en curso.')).toBeVisible();
  await expect(one.page.getByRole('button', { name: 'Asignar repartidor' })).toHaveCount(0);
  expect([...one.errors, ...two.errors]).toEqual([]);
});

test('the central approves a shift, sees what the plant cannot cover, and rejects another with a reason', async ({
  actors,
}) => {
  const tag = randomTag();
  const own = await plant(tag);
  const stamps = { createdAt: new Date(), updatedAt: new Date() };
  const request = async (key: string, load: Record<string, number>) => {
    const driver = key === 'reparto' ? own.person(key) : await createTestAccount(`${tag}-${key}`);
    if (key !== 'reparto') {
      await writeDocument(`distributors/${own.id}/members/${driver.uid}`, {
        uid: driver.uid,
        distributorId: own.id,
        role: 'driver',
        active: true,
        displayName: driver.displayName,
        distributorName: own.name,
        ...stamps,
      });
    }
    const shiftId = uniqueAutoId('E2eReq');
    await writeDocument(`distributors/${own.id}/shifts/${shiftId}`, {
      driverUid: driver.uid,
      driverName: driver.displayName,
      status: 'requested',
      vehicle: {
        vehicleId: 'v00',
        kind: 'motorcycle',
        name: 'Moto roja',
        plate: 'RWK-001',
        capacityCylinders: 60,
      },
      helper: null,
      declaredLoad: load,
      approvedLoad: null,
      startOdometerKm: 1200,
      decidedBy: null,
      decidedAt: null,
      rejectionNote: null,
      currentOrderId: null,
      ...stamps,
    });
    await writeDocument(`distributors/${own.id}/driverShifts/${driver.uid}`, {
      shiftId,
      updatedAt: new Date(),
    });
    return { driver, shiftId };
  };
  const big = await request('reparto', { p00: 30 });
  const small = await request('otro', { p00: 15 });
  const central = await actors.open(DESKTOP);
  await signInAs(central.page, own.person('central'), '/central');
  const { page } = central;

  await page.goto(SHIFTS);
  await expect(heading(page, 'Jornadas.')).toBeVisible();
  const cardOf = (name: string) =>
    page.getByRole('article').filter({ has: heading(page, name, 3) });
  await expect(cardOf(big.driver.displayName)).toContainText('Pidió 30 · en planta 40 llenos');
  await expect(cardOf(big.driver.displayName)).toContainText('Moto roja');
  await noViolations(page);

  await cardOf(big.driver.displayName).getByRole('button', { name: 'Aprobar salida' }).click();
  await expect(page.getByText(`Aprobaste la salida de ${big.driver.displayName}.`)).toBeVisible();
  expect(await readDocument(`distributors/${own.id}/shifts/${big.shiftId}`)).toMatchObject({
    status: 'approved',
    approvedLoad: { p00: 30 },
  });
  expect(await readDocument(`distributors/${own.id}/plantStock/p00`)).toMatchObject({ full: 10 });

  // The plant holds 10 now: the other shift asks for 15 and cannot go; the central says so.
  await expect(cardOf(small.driver.displayName)).toContainText('En planta faltan 5.');
  await expect(
    cardOf(small.driver.displayName).getByRole('button', { name: 'Aprobar salida' }),
  ).toBeDisabled();
  await expect(page.locator('#en-reparto')).toBeVisible();
  await expect(page.getByText(big.driver.displayName).last()).toBeVisible();

  await cardOf(small.driver.displayName).getByRole('button', { name: 'Rechazar' }).click();
  await button(page, 'Rechazar jornada').click();
  await expect(page.getByText('Cuenta por qué no sale la jornada.')).toBeVisible();
  await page.getByLabel('Por qué no sale').fill('Hoy no hay balones para esa carga');
  await button(page, 'Rechazar jornada').click();
  await expect(
    page.getByText(`Rechazaste la salida de ${small.driver.displayName}.`),
  ).toBeVisible();
  expect(await readDocument(`distributors/${own.id}/shifts/${small.shiftId}`)).toMatchObject({
    status: 'rejected',
    rejectionNote: 'Hoy no hay balones para esa carga',
  });
  expect(await readDocument(`distributors/${own.id}/plantStock/p00`)).toMatchObject({ full: 10 });
  expect(central.errors).toEqual([]);
});
