// PLAN 4.2 and 4.6: the customer orders from the page of a distributor, follows the order, cancels
// it, rates it and asks for the same again. The map tiles and the geocoder are answered locally.
// Runs at 390 and 1440 px, against an emulator build that has ordering open (the closed build is
// tested in orders-closed.spec.ts).
import { expect, type Page, type TestInfo } from '@playwright/test';
import { test } from '../support/actors';
import {
  createTestAccount,
  readDocument,
  uniqueAutoId,
  uniqueTag,
} from '../support/emulator-admin';
import {
  NORTE,
  NORTE_PATH,
  OUTSIDE,
  saveAddress,
  stubMapServices,
  writeFinishedOrder,
} from '../support/order-fixtures';
import { ownDistributor } from '../support/own-distributor';
import { signInAs, signInHere } from '../support/sign-in';
import { dismissStorageNotice } from '../support/storage-notice';

test.skip(
  process.env.E2E_EMULATORS !== 'true' || process.env.E2E_ORDERS === 'closed',
  'Needs the seeded emulators with ordering open: run with E2E_EMULATORS=true',
);
test.slow();

const ORDER_FORM = `${NORTE_PATH}/pedir`;
const BUTTON = 'Hacer pedido';
const NEW_ORDER_URL = /\/pedidos\/[^/?]+\?d=gas-demo-norte$/;

const addRefill = (page: Page, times: number, product = 'Balón 10 kg Marca Uno') =>
  page
    .getByRole('button', { name: `Agregar ${product}, recarga`, exact: true })
    .click()
    .then(async () => {
      const more = page
        .getByRole('group', { name: `${product}, recarga` })
        .getByRole('button', { name: 'Agregar uno' });
      for (let count = 1; count < times; count += 1) await more.click();
    });

const summary = (page: Page) => page.getByRole('region', { name: 'Tu pedido' });
const orderIdOf = (page: Page) => new URL(page.url()).pathname.split('/').pop() ?? '';

/**
 * A shop of the test for the orders written already finished (`writeFinishedOrder`): the 10 kg
 * refill on sale at S/ 48.00 and a 15 kg cylinder no longer sold.
 */
const shopWithHistory = (testInfo: TestInfo) =>
  ownDistributor(uniqueTag(testInfo), {
    products: [
      { id: 'p00', brand: 'Marca Uno', weightKg: 10, refillPriceCents: 4800 },
      { id: 'p04', brand: 'Marca Dos', weightKg: 15, refillPriceCents: 7000, active: false },
    ],
  });

/** A customer with an address near the plant, signed in and standing on the order form. */
async function openForm(page: Page, testInfo: Parameters<typeof uniqueTag>[0], cart = '') {
  await dismissStorageNotice(page);
  await stubMapServices(page);
  const account = await createTestAccount(uniqueTag(testInfo));
  await saveAddress(account);
  await signInAs(page, account, '/inicio');
  await page.goto(cart ? `${ORDER_FORM}?c=${cart}` : ORDER_FORM);
  await expect(page.getByRole('heading', { level: 1, name: 'Haz tu pedido.' })).toBeVisible();
  return account;
}

async function placeOrder(page: Page) {
  await page.getByRole('button', { name: BUTTON, exact: true }).click();
  await expect(page).toHaveURL(NEW_ORDER_URL);
  await expect(page.getByRole('heading', { level: 1, name: 'Pedido enviado.' })).toBeVisible();
}

test('a complete order from the page of the distributor is saved as it was shown', async ({
  page,
}, testInfo) => {
  const account = await openForm(page, testInfo);
  await page.goto(NORTE_PATH);
  await page.getByRole('link', { name: 'Hacer un pedido' }).click();
  await expect(page).toHaveURL(new RegExp(`${ORDER_FORM}$`));

  await addRefill(page, 2);
  await expect(summary(page).getByText('2 × Balón 10 kg · Marca Uno')).toBeVisible();
  await expect(
    summary(page).getByText('Total a pagar: S/ 96.00. Precio final, con impuestos y reparto.'),
  ).toBeVisible();
  await expect(
    summary(page).getByText('Pagas al recibir, directo a Gas Demo Norte.'),
  ).toBeVisible();
  await expect(
    summary(page).getByText(/Tiempo estimado: unos \d+ minutos \(referencia, no garantía\)\./),
  ).toBeVisible();
  await expect(summary(page).getByText(/^Recarga: entregas un balón vacío/)).toBeVisible();
  await expect(summary(page).getByText('Hacer pedido', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Nombre de quien recibe')).toHaveValue(account.displayName);
  await expect(page.getByLabel('Celular')).toHaveValue(account.phone);
  await expect(page.getByRole('radio', { name: /Casa/ })).toBeChecked();

  await placeOrder(page);
  await expect(page.getByText('Tiempo estimado: unos', { exact: false }).first()).toBeVisible();
  await expect(page.getByText(/^Recarga: entregas un balón vacío/)).toBeVisible();
  await expect(page.getByText(/Hoy, \d{1,2}:\d{2}/).first()).toBeVisible();
  await expect(page.getByText(/^Actualizado \d{1,2}:\d{2}/)).toBeVisible();
  await expect(page.getByText('S/ 48.00 cada uno')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Actualizar' })).toBeVisible();
  await expect(page.getByText('Pagas al recibir, directo a Gas Demo Norte.')).toBeVisible();
  await expect(page.getByText(/Si hueles a gas: no enciendas luces ni fuego/)).toBeVisible();
  await expect(
    page.getByRole('link', { name: /Libro de Reclamaciones de Gas Demo Norte/ }),
  ).toBeVisible();
  await expect(page.getByText('2 × Balón 10 kg · Marca Uno')).toBeVisible();
  await expect(page.getByText('S/ 96.00').first()).toBeVisible();

  const id = orderIdOf(page);
  expect(await readDocument(`distributors/${NORTE.id}/orders/${id}`)).toMatchObject({
    status: 'pending',
    customerUid: account.uid,
    totalCents: 9600,
    promisedMinutes: expect.any(Number),
  });
  expect(await readDocument(`distributors/${NORTE.id}/orderContacts/${id}`)).toMatchObject({
    customerName: account.displayName,
    customerPhone: account.phone,
    address: { line: 'Calle Casa 123', reference: 'Portón verde' },
  });
});

test('the conditions are folded and closed but in the page; the refill notice follows the cart', async ({
  page,
}, testInfo) => {
  await openForm(page, testInfo, 'p00-full-1');
  const conditions = summary(page).locator('details');
  await expect(conditions).not.toHaveAttribute('open', '');
  await expect(conditions.locator('summary')).toHaveText(
    'Condiciones del pedido: balón completo y tus datos',
  );
  await expect(conditions.getByText(/^Balón completo: incluye el envase\./)).toBeHidden();
  await expect(conditions.getByText(/^Balón completo: incluye el envase\./)).toHaveCount(1);
  await expect(summary(page).getByText(/^Recarga: entregas un balón vacío/)).toHaveCount(0);

  await conditions.locator('summary').focus();
  await page.keyboard.press('Enter');
  await expect(conditions.getByText(/^Balón completo: incluye el envase\./)).toBeVisible();
  await expect(
    conditions.getByText(/^Hornilla solo te conecta con la distribuidora/),
  ).toBeVisible();
  await expect(conditions.getByText(/^Su repartidor ve tus datos solo cuando/)).toBeVisible();

  // The form is replaced once the profile and the addresses arrive (the saved address shows):
  // the conditions the reader opened stay open, and only then is the layout measured.
  await expect(page.getByText('Calle Casa 123').first()).toBeVisible();
  await expect(conditions).toHaveAttribute('open', '');
  const claims = summary(page).getByRole('link', { name: /Contacto y reclamos/ });
  const button = summary(page).getByRole('button', { name: BUTTON, exact: true });
  expect((await button.boundingBox())!.y).toBeLessThan((await claims.boundingBox())!.y);
});

test('at the limit of cylinders the form says so, and the total bar only leads to the summary', async ({
  page,
}, testInfo) => {
  await openForm(page, testInfo, 'p00-refill-2');
  await expect(page.getByText(/Llegaste al máximo/)).toHaveCount(0);
  const stepper = page.getByRole('group', { name: 'Balón 10 kg Marca Uno, recarga' });
  const more = stepper.getByRole('button', { name: 'Agregar uno' });
  while (await more.isEnabled()) {
    const before = (await stepper.textContent()) ?? '';
    await more.click();
    // Each tap lands before the next: the last one is what disables the button.
    await expect(stepper).not.toHaveText(before);
  }

  await expect(page.getByText(/^Llegaste al máximo \(\d+ balones por pedido\)$/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Hacer pedido', exact: true })).toHaveCount(1);
  await expect(page.getByRole('link', { name: 'Revisar y pedir' })).toHaveCount(0);
});

test('a visitor signs in and comes back to the same order, with nothing personal in the address or the storage', async ({
  page,
}, testInfo) => {
  await dismissStorageNotice(page);
  const account = await createTestAccount(uniqueTag(testInfo));
  await saveAddress(account);
  await page.goto(ORDER_FORM);
  await addRefill(page, 2);
  await addRefill(page, 1, 'Balón 10 kg Marca Dos');
  await expect(summary(page).getByText('Ingresar para pedir', { exact: true })).toBeVisible();

  await summary(page).getByRole('link', { name: 'Ingresar para pedir' }).click();
  await expect(page).toHaveURL(/\/ingresar\?desde=/);
  await signInHere(page, account);

  await expect(page).toHaveURL(/\/d\/gas-demo-norte\/pedir\?c=/);
  await expect(summary(page).getByText('2 × Balón 10 kg · Marca Uno')).toBeVisible();
  await expect(summary(page).getByText('1 × Balón 10 kg · Marca Dos')).toBeVisible();
  await expect(page.getByRole('radio', { name: /Casa/ })).toBeChecked();
  const address = decodeURIComponent(page.url());
  for (const personal of [account.email, account.uid, account.phone, account.displayName]) {
    expect(address).not.toContain(personal);
  }
  const storage = await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]));
  expect(storage).not.toContain(account.phone);
  expect(storage).not.toContain('Calle Casa');
});

test('with no address yet it asks for one on the same screen and keeps the order', async ({
  page,
}, testInfo) => {
  await dismissStorageNotice(page);
  await stubMapServices(page);
  const account = await createTestAccount(uniqueTag(testInfo));
  await signInAs(page, account, '/inicio');
  await page.goto(`${ORDER_FORM}?c=p00-refill-2`);

  await expect(page.getByText('Todavía no tienes direcciones.')).toBeVisible();
  await page.getByLabel('Buscar una dirección').fill('Parque Uno Lima');
  await page.getByRole('button', { name: 'Buscar', exact: true }).click();
  await page.getByRole('button', { name: 'Parque Uno, Lima, Perú' }).click();
  await page.getByLabel('Nombre', { exact: true }).fill('Casa');
  await page.getByRole('button', { name: 'Guardar dirección' }).click();

  await expect(page).toHaveURL(/\/d\/gas-demo-norte\/pedir\?c=p00-refill-2$/);
  await expect(page.getByRole('radio', { name: /Casa/ })).toBeChecked();
  await expect(summary(page).getByText('2 × Balón 10 kg · Marca Uno')).toBeVisible();
  await expect(summary(page).getByText(/Tiempo estimado: unos \d+ minutos/)).toBeVisible();
  await expect(page.getByRole('button', { name: BUTTON, exact: true })).toBeEnabled();
});

test('an address outside the zone says so and cannot be sent', async ({ page }, testInfo) => {
  const account = await openForm(page, testInfo, 'p00-refill-1');
  await saveAddress(account, OUTSIDE, 'Lejos', 'a1');
  await page.reload();

  await page.getByRole('radio', { name: /Lejos/ }).click();
  await expect(page.getByText('Fuera de la zona de reparto')).toBeVisible();
  await expect(page.getByText('Gas Demo Norte no llega hasta esta dirección.')).toBeVisible();
  await expect(page.getByRole('button', { name: BUTTON, exact: true })).toBeDisabled();
  await page.getByRole('radio', { name: /Casa/ }).click();
  await expect(page.getByRole('button', { name: BUTTON, exact: true })).toBeEnabled();
});

test('with an order in progress a second one is refused and only one exists', async ({
  page,
}, testInfo) => {
  const account = await openForm(page, testInfo, 'p00-refill-1');
  await placeOrder(page);
  const first = orderIdOf(page);

  await page.goto(`${ORDER_FORM}?c=p00-refill-2`);
  await page.getByRole('button', { name: BUTTON, exact: true }).click();
  await expect(
    page.getByText(
      'Ya tienes un pedido en curso con Gas Demo Norte. Podrás hacer otro cuando se entregue o se cancele.',
    ),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/pedir\?c=/);

  expect(await readDocument(`distributors/${NORTE.id}/liveOrders/${account.uid}`)).toMatchObject({
    orderId: first,
  });
  await page.goto(`/pedidos?d=${NORTE.slug}`);
  await expect(page.getByRole('heading', { name: 'Tu pedido en curso' })).toBeVisible();
  await expect(page.getByRole('article')).toHaveCount(1);
});

test('two taps on the button in the same instant create one order', async ({ page }, testInfo) => {
  await openForm(page, testInfo, 'p00-refill-1');
  await expect(page.getByRole('button', { name: BUTTON, exact: true })).toBeEnabled();
  await page
    .getByRole('button', { name: BUTTON, exact: true })
    .evaluate((button: HTMLButtonElement) => {
      button.click();
      button.click();
    });
  await expect(page).toHaveURL(NEW_ORDER_URL);

  await page.goto(`/pedidos?d=${NORTE.slug}`);
  await expect(page.getByRole('article')).toHaveCount(1);
});

test('the follow-up keeps the last copy offline and says so; its buttons are finger-sized and apart', async ({
  page,
  context,
}, testInfo) => {
  await openForm(page, testInfo, 'p00-refill-1');
  await placeOrder(page);
  const refresh = page.getByRole('button', { name: 'Actualizar' });
  const cancel = page.getByRole('button', { name: 'Cancelar pedido' });
  expect((await refresh.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  const [refreshBox, cancelBox] = [await refresh.boundingBox(), await cancel.boundingBox()];
  expect(cancelBox!.y - (refreshBox!.y + refreshBox!.height)).toBeGreaterThan(48);
  // On a phone the contact of the distributor stands between the line of progress and the detail.
  if ((page.viewportSize()?.width ?? 0) < 1024) {
    const call = page.getByRole('link', { name: /Llamar/ });
    const detail = page.getByRole('list', { name: 'Productos del pedido' });
    expect((await call.boundingBox())!.y).toBeLessThan((await detail.boundingBox())!.y);
  }

  await context.setOffline(true);
  await refresh.click();
  // The strip says it, once: the line of the follow-up steps aside.
  await expect(page.getByText('Sin conexión. Mostrando lo último que se guardó.')).toBeVisible();
  await expect(page.getByText('Sin conexión: mostrando lo último que vimos')).toBeHidden();
  await expect(page.getByRole('heading', { level: 1, name: 'Pedido enviado.' })).toBeVisible();
  await context.setOffline(false);
});

test('the customer cancels a pending order after being asked, and it is recorded', async ({
  page,
}, testInfo) => {
  await openForm(page, testInfo, 'p00-refill-1');
  await placeOrder(page);
  const id = orderIdOf(page);

  await page.getByRole('button', { name: 'Cancelar pedido' }).click();
  await expect(page.getByText('¿Cancelar este pedido? No tiene costo.')).toBeVisible();
  await page.getByRole('button', { name: 'Conservar mi pedido' }).click();
  await expect(page.getByRole('button', { name: 'Cancelar pedido' })).toBeVisible();
  await page.getByRole('button', { name: 'Cancelar pedido' }).click();
  await page
    .getByRole('group', { name: '¿Cancelar este pedido? No tiene costo.' })
    .getByRole('button', { name: 'Cancelar pedido' })
    .click();

  await expect(page.getByRole('heading', { level: 1, name: 'Pedido cancelado.' })).toBeVisible();
  await expect(page.getByText('Cancelaste tu pedido.').first()).toBeVisible();
  expect(await readDocument(`distributors/${NORTE.id}/orders/${id}`)).toMatchObject({
    status: 'cancelled',
    cancellation: { reason: 'customerRequest' },
  });
});

test('an order the distributor cancelled shows its reason, and the note comes from the log', async ({
  page,
}, testInfo) => {
  await dismissStorageNotice(page);
  const account = await createTestAccount(uniqueTag(testInfo));
  const shop = await shopWithHistory(testInfo);
  const id = uniqueAutoId('E2e');
  await writeFinishedOrder(shop, account, {
    id,
    status: 'cancelled',
    reason: 'other',
    note: 'Cerramos por hoy',
    lines: [{ productId: 'p00', quantity: 1, unitPriceCents: 4800, name: 'Balón 10 kg' }],
  });
  await signInAs(page, account, '/inicio');
  await page.goto(`/pedidos/${id}?d=${shop.slug}`);

  await expect(
    page.getByText(`${shop.name} canceló tu pedido. Motivo: Otro motivo: Cerramos por hoy`),
  ).toBeVisible();
});

test('a delivered order is rated once, with the words of the notice', async ({
  page,
}, testInfo) => {
  await dismissStorageNotice(page);
  const account = await createTestAccount(uniqueTag(testInfo));
  const shop = await shopWithHistory(testInfo);
  const id = uniqueAutoId('E2e');
  await writeFinishedOrder(shop, account, {
    id,
    status: 'delivered',
    lines: [{ productId: 'p00', quantity: 2, unitPriceCents: 4800, name: 'Balón 10 kg' }],
  });
  await signInAs(page, account, '/inicio');
  await page.goto(`/pedidos/${id}?d=${shop.slug}`);

  // The rating is of the person who delivered, and that person never sees it (user, 2026-12-13).
  await expect(page.getByText('¿Cómo te trató la persona que te llevó el gas?')).toBeVisible();
  await expect(
    page.getByText('Quien te entregó el pedido no la ve ni sabe quién la puso.', { exact: false }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Enviar calificación' })).toBeDisabled();
  await page.getByRole('radio', { name: '4 estrellas' }).click();
  await page.getByRole('button', { name: 'Enviar calificación' }).click();

  await expect(page.getByText('Gracias por calificar.').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Enviar calificación' })).toHaveCount(0);
  await expect(
    page.getByText('Calificaste la entrega. Quien te la entregó no ve tu calificación.'),
  ).toBeVisible();
  expect(await readDocument(`distributors/${shop.id}/ratings/${id}`)).toMatchObject({
    customerUid: account.uid,
    driverUid: 'driver-x',
    score: 4,
  });
  expect(await readDocument(`distributors/${shop.id}/orders/${id}`)).not.toHaveProperty('rating');
});

test('"Pedir lo mismo" opens the form with what is still sold and sends nothing by itself', async ({
  page,
}, testInfo) => {
  await dismissStorageNotice(page);
  const account = await createTestAccount(uniqueTag(testInfo));
  const shop = await shopWithHistory(testInfo);
  await saveAddress(account, { lat: shop.plant.latitude, lng: shop.plant.longitude });
  const id = uniqueAutoId('E2e');
  await writeFinishedOrder(shop, account, {
    id,
    status: 'delivered',
    lines: [
      { productId: 'p00', quantity: 2, unitPriceCents: 4000, name: 'Balón 10 kg' },
      { productId: 'p04', quantity: 1, unitPriceCents: 7000, name: 'Balón 15 kg' },
    ],
  });
  await signInAs(page, account, '/inicio');
  await page.goto(`/pedidos?d=${shop.slug}`);
  await expect(page.getByRole('heading', { name: 'Pedidos anteriores' })).toBeVisible();

  await page.getByRole('button', { name: 'Pedir lo mismo' }).click();
  await expect(page.getByText('Ya no se vende como la última vez:')).toBeVisible();
  await expect(page.getByText(/Balón 15 kg · Marca Uno, recarga/)).toBeVisible();
  await page.getByRole('button', { name: 'Seguir con lo demás' }).click();

  await expect(page).toHaveURL(new RegExp(`/d/${shop.slug}/pedir\\?c=p00-refill-2$`));
  // Today's price, not the one of the old order (S/ 40.00 then, S/ 48.00 now).
  await expect(summary(page).getByText('S/ 96.00').first()).toBeVisible();
  await expect(page.getByRole('button', { name: BUTTON, exact: true })).toBeEnabled();
  expect(await readDocument(`distributors/${shop.id}/liveOrders/${account.uid}`)).toBeNull();
});

test('without a connection the order cannot be sent and says why', async ({
  page,
  context,
}, testInfo) => {
  await openForm(page, testInfo, 'p00-refill-1');
  await context.setOffline(true);

  await expect(
    page.getByText('Sin conexión: para hacer el pedido necesitas internet.'),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: BUTTON, exact: true })).toBeDisabled();
});
