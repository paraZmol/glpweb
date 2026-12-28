// role-walker
// Pass of 2026-12-14 before closing phase 4: what a person finds when an offer ends, runs out or
// is switched off while somebody orders; several offers at once; the rating of the delivery; the
// terms again on an older edition. EVERYTHING HERE IS INVENTED.
import { expect, type Page } from '@playwright/test';
import { runOncePerActorDevices, test } from '../support/actors';
import { DESKTOP, PHONE } from '../support/actors';
import { placePin } from '../support/central-pin';
import { freezeScreen, lookAway, makeLookable } from '../support/tab-visibility';
import {
  createTestAccount,
  findDocumentId,
  deleteDocument,
  patchDocument,
  readDocument,
  uniqueTag,
  writeDocument,
} from '../support/emulator-admin';
import { countFirestoreReads, untilListening } from '../support/firestore-reads';
import { saveAddress, stubMapServices } from '../support/order-fixtures';
import { signInAs } from '../support/sign-in';
import { ownDistributor } from '../support/own-distributor';
import {
  approveShiftOf,
  customerOf,
  h1,
  ORDER_BUTTON,
  orderPath,
  ownShop,
  pendingCards,
  sendOrderTo,
  staffOf,
} from '../support/own-shop-orders';
import type { OwnDistributor } from '../support/own-distributor';

test.skip(
  process.env.E2E_EMULATORS !== 'true' || process.env.E2E_ORDERS === 'closed',
  'Needs the seeded emulators with ordering open: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();
test.slow();

const DAY_MS = 24 * 60 * 60 * 1000;

async function publish(
  shop: OwnDistributor,
  slot: string,
  extra: Record<string, unknown> = {},
): Promise<void> {
  const now = new Date();
  await writeDocument(`distributors/${shop.id}/promotions/${slot}`, {
    title: 'Semana del gas',
    type: 'amountOff',
    amountCents: 1000,
    productIds: ['p00'],
    saleMode: 'refill',
    startsAt: new Date(now.getTime() - 60_000),
    endsAt: new Date(now.getTime() + 7 * DAY_MS),
    active: true,
    maxUnitsPerOrder: 2,
    totalUnits: null,
    soldUnits: 0,
    conditions: '',
    createdBy: shop.founder.uid,
    createdAt: now,
    updatedAt: now,
    switchedOffBy: null,
    switchedOffAt: null,
    ...extra,
  });
  await patchDocument(`distributors/${shop.id}/products/p00`, {
    promotedUntil: new Date(now.getTime() + 7 * DAY_MS),
  });
}

const rawError = (page: Page) =>
  page.getByText(/permission|PERMISSION|FirebaseError|undefined|\[object|Missing or insufficient/);

const PRICES_CHANGED =
  'Los precios o los productos cambiaron mientras armabas tu pedido. Revisa el total y vuelve a tocar «Hacer pedido».';

/** The offer stops applying while the form is open: told, then the order goes at list price. */
const WAYS_AN_OFFER_STOPS: [string, (shop: OwnDistributor) => Promise<void>][] = [
  [
    'is switched off',
    (shop) =>
      patchDocument(`distributors/${shop.id}/promotions/o00`, {
        active: false,
        switchedOffAt: new Date(),
        switchedOffBy: shop.founder.uid,
      }),
  ],
  ['runs out', (shop) => patchDocument(`distributors/${shop.id}/promotions/o00`, { soldUnits: 2 })],
  [
    'ends',
    (shop) =>
      patchDocument(`distributors/${shop.id}/promotions/o00`, {
        endsAt: new Date(Date.now() - 1000),
      }),
  ],
];

for (const [way, stop] of WAYS_AN_OFFER_STOPS) {
  test(`the offer ${way} while the customer has the form open: the form says so and the order is at list price`, async ({
    actors,
  }, testInfo) => {
    const shop = await ownShop(testInfo);
    await publish(shop, 'o00', way === 'runs out' ? { totalUnits: 2 } : {});
    const { actor: customer } = await customerOf(actors, shop, testInfo);
    const { page } = customer;
    await page.goto(`/d/${shop.slug}/pedir?c=p00-refill-2`);
    await expect(page.getByText('Ahorras S/ 20.00 con ofertas.').first()).toBeVisible();
    await stop(shop);
    await button(page, ORDER_BUTTON).click();
    await expect(page.getByText(PRICES_CHANGED)).toBeVisible();
    await expect(page).toHaveURL(/\/pedir/);
    await expect(rawError(page)).toHaveCount(0);
    await expect(page.getByText('Ahorras S/ 20.00 con ofertas.')).toHaveCount(0);
    await page.screenshot({
      path: `.private/capturas-cierre-fase4/oferta-${way.replace(' ', '-')}-390.png`,
    });
    await button(page, ORDER_BUTTON).click();
    await expect(h1(page, 'Pedido enviado.')).toBeVisible();
    const orderId = new URL(page.url()).pathname.split('/').pop() ?? '';
    expect(await readDocument(orderPath(shop, orderId))).toMatchObject({
      totalCents: 10_000,
      lines: [{ quantity: 2, unitPriceCents: 5000, promotionId: null }],
    });
    expect(customer.errors).toEqual([]);
  });
}

test('four products with an offer each and the cap of 3: form, confirmation and stored order say the same', async ({
  actors,
}, testInfo) => {
  const shop = await ownDistributor(uniqueTag(testInfo), {
    products: ['p00', 'p01', 'p02', 'p03'].map((id, index) => ({
      id,
      brand: `Marca ${index}`,
      weightKg: 10,
      refillPriceCents: 5000,
    })),
  });
  await patchDocument(`distributors/${shop.id}`, { maxCylindersPerOrder: 6 });
  const now = new Date();
  const ends = new Date(now.getTime() + 7 * DAY_MS);
  for (const [index, id] of ['p00', 'p01', 'p02', 'p03'].entries()) {
    await writeDocument(`distributors/${shop.id}/promotions/o0${index}`, {
      title: `Oferta ${index}`,
      type: 'amountOff',
      amountCents: 1000,
      productIds: [id],
      saleMode: 'refill',
      startsAt: new Date(now.getTime() - 60_000),
      endsAt: ends,
      active: true,
      maxUnitsPerOrder: 2,
      totalUnits: null,
      soldUnits: 0,
      conditions: '',
      createdBy: shop.founder.uid,
      createdAt: now,
      updatedAt: now,
      switchedOffBy: null,
      switchedOffAt: null,
    });
    await patchDocument(`distributors/${shop.id}/products/${id}`, { promotedUntil: ends });
  }
  // A second offer on the first product: the customer is shown only the cheaper one.
  await writeDocument(`distributors/${shop.id}/promotions/o04`, {
    title: 'Mejor oferta',
    type: 'percentOff',
    percent: 30,
    productIds: ['p00'],
    saleMode: 'refill',
    startsAt: new Date(now.getTime() - 60_000),
    endsAt: ends,
    active: true,
    maxUnitsPerOrder: 2,
    totalUnits: null,
    soldUnits: 0,
    conditions: '',
    createdBy: shop.founder.uid,
    createdAt: now,
    updatedAt: now,
    switchedOffBy: null,
    switchedOffAt: null,
  });
  const customer = await actors.open(PHONE);
  await stubMapServices(customer.page);
  const account = await createTestAccount(uniqueTag(testInfo));
  await saveAddress(account, { lat: shop.plant.latitude, lng: shop.plant.longitude });
  await signInAs(customer.page, account, '/inicio');
  const { page } = customer;
  await page.goto(`/d/${shop.slug}/pedir?c=p00-refill-1.p01-refill-1.p02-refill-1.p03-refill-1`);
  await expect(page.getByRole('radio', { name: /Casa/ })).toBeChecked();
  await page.screenshot({
    path: '.private/capturas-cierre-fase4/cuatro-ofertas-390.png',
    fullPage: true,
  });
  await expect(
    page.getByText(
      'Cada pedido lleva como máximo 3 ofertas distintas: se aplican las que más ahorran.',
    ),
  ).toBeVisible();
  // Also where the offer is read and on the line it leaves at list price (2026-12-14).
  await expect(
    page.getByText(/^Esta oferta no entra: tu pedido ya tiene 3 ofertas distintas\./),
  ).toHaveCount(1);
  await expect(page.getByText('Sin oferta: el pedido ya tiene 3 ofertas distintas.')).toBeVisible();
  await expect(page.getByText('Ahorras S/ 35.00 con ofertas.')).toBeVisible();
  // The bar leads to the button with what is paid still in sight, not only the button.
  await page.getByRole('link', { name: 'Ver resumen' }).click();
  await page.getByRole('link', { name: 'Ir a pedir' }).click();
  const placeOrder = page.getByRole('button', { name: ORDER_BUTTON, exact: true });
  await expect(placeOrder).toBeInViewport({ ratio: 1 });
  await expect(page.getByText('Ahorras S/ 35.00 con ofertas.')).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: '.private/capturas-cierre-fase4/ir-a-pedir-390.png' });
  await placeOrder.click();
  await expect(page.getByRole('heading', { level: 1, name: 'Pedido enviado.' })).toBeVisible();
  await page.screenshot({
    path: '.private/capturas-cierre-fase4/cuatro-ofertas-confirmacion-390.png',
    fullPage: true,
  });
  const orderId = new URL(page.url()).pathname.split('/').pop() ?? '';
  const order = await readDocument(`distributors/${shop.id}/orders/${orderId}`);
  expect(order).toMatchObject({ totalCents: 16_500 });
  const lines = order?.lines as { productId: string; promotionId: string | null }[];
  expect(lines.map((line) => [line.productId, line.promotionId])).toEqual([
    ['p00', 'o04'],
    ['p01', 'o01'],
    ['p02', 'o02'],
    ['p03', null],
  ]);
  expect(customer.errors).toEqual([]);
});

const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' });

/** What the office writes when a driver delivers (rules bypassed, as the seed does). */
async function deliveredBy(shop: OwnDistributor, orderId: string, driverUid: string) {
  const at = new Date();
  await patchDocument(orderPath(shop, orderId), {
    status: 'delivered',
    driverUid,
    deliveredAt: at,
    updatedAt: at,
    payment: { method: 'cash', amountCents: 5000, paidWithCents: 5000, changeCents: 0 },
  });
}

test('a driver who ordered for itself and delivered it is not asked to rate; promoted to the office it reads none of its deliveries', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  const uno = shop.person('uno');
  await saveAddress(uno, { lat: shop.plant.latitude, lng: shop.plant.longitude });
  const driver = await staffOf(actors, shop, 'uno', '/reparto');
  const { page } = driver;
  await stubMapServices(page);
  const ownOrderId = await sendOrderTo(page, shop);
  await deliveredBy(shop, ownOrderId, uno.uid);
  await page.goto(`/pedidos/${ownOrderId}?d=${shop.slug}`);
  await expect(h1(page, 'Entregado.')).toBeVisible();
  await expect(page.getByRole('radio', { name: /estrellas?$/ })).toHaveCount(0);
  await expect(page.getByText('¿Cómo te trató la persona que te llevó el gas?')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Pedir lo mismo' })).toBeVisible();
  await page.screenshot({
    path: '.private/capturas-cierre-fase4/repartidor-su-entrega-390.png',
    fullPage: true,
  });

  // Another customer rates a delivery of the same driver.
  const { actor: customer } = await customerOf(actors, shop, testInfo);
  const otherId = await sendOrderTo(customer.page, shop);
  await deliveredBy(shop, otherId, uno.uid);
  await customer.page.goto(`/pedidos/${otherId}?d=${shop.slug}`);
  await customer.page.getByRole('radio', { name: '2 estrellas' }).click();
  await button(customer.page, 'Enviar calificación').click();
  await expect(customer.page.getByText('Gracias por calificar.').first()).toBeVisible();
  expect(await readDocument(`distributors/${shop.id}/ratings/${otherId}`)).toMatchObject({
    score: 2,
    driverUid: uno.uid,
  });

  // Promoted to the office: the ratings of its own deliveries stay hidden, with no raw error.
  await patchDocument(`distributors/${shop.id}/members/${uno.uid}`, { role: 'dispatcher' });
  const desk = await actors.open(DESKTOP);
  await signInAs(desk.page, uno, '/central');
  await desk.page.goto('/central/pedidos');
  await button(desk.page, 'Calificaciones').click();
  await expect(
    desk.page.getByRole('heading', { name: 'Aún no hay calificaciones.' }),
  ).toBeVisible();
  await expect(desk.page.getByRole('img', { name: '2 de 5 estrellas' })).toHaveCount(0);
  await expect(rawError(desk.page)).toHaveCount(0);
  await desk.page.screenshot({
    path: '.private/capturas-cierre-fase4/central-exrepartidor-calificaciones-1440.png',
  });
  expect([...driver.errors, ...customer.errors, ...desk.errors]).toEqual([]);
});

const TERMS_BOX = /Acepto los Términos y condiciones/;
const PRIVACY_BOX = /Leí la Política de privacidad/;
const OLD = { version: '0.1', acceptedAt: new Date(Date.now() - 60_000) };
// The editions in force (src/domain/legal/versions.ts): every seeded account holds their history.
const CURRENT_TERMS = '0.11';
const CURRENT_PRIVACY = '0.12';

for (const [terms, privacy] of [
  ['0.0', '0.0'],
  ['0.10', '0.11'],
]) {
  test(`a driver on terms ${terms} and privacy ${privacy} goes through the new ones and lands on /reparto`, async ({
    actors,
  }, testInfo) => {
    const shop = await ownShop(testInfo);
    const uno = shop.person('uno');
    await patchDocument(`users/${uno.uid}`, {
      terms: { ...OLD, version: terms },
      privacy: { ...OLD, version: privacy },
    });
    // The account never held the current editions: no line of history for them either.
    await deleteDocument(`users/${uno.uid}/acceptances/terms-${CURRENT_TERMS}`);
    await deleteDocument(`users/${uno.uid}/acceptances/privacy-${CURRENT_PRIVACY}`);
    // What the app left when that edition was accepted: one line of history per text.
    await writeDocument(`users/${uno.uid}/acceptances/terms-${terms}`, {
      document: 'terms',
      ...OLD,
      version: terms,
    });
    await writeDocument(`users/${uno.uid}/acceptances/privacy-${privacy}`, {
      document: 'privacy',
      ...OLD,
      version: privacy,
    });
    const driver = await actors.open(PHONE);
    const { page } = driver;
    await signInAs(page, uno, '/aceptar-terminos');
    await expect(h1(page, 'Actualizamos los términos.')).toBeVisible();
    await page.screenshot({
      path: '.private/capturas-cierre-fase4/terminos-nuevos-repartidor-390.png',
    });
    await page.getByRole('checkbox', { name: TERMS_BOX }).check();
    await page.getByRole('checkbox', { name: PRIVACY_BOX }).check();
    await button(page, 'Aceptar y continuar').click();
    await expect(page).toHaveURL(/\/reparto$/);
    await expect(h1(page, /./)).toBeVisible();
    expect(await readDocument(`users/${uno.uid}`)).toMatchObject({
      terms: { version: CURRENT_TERMS },
      privacy: { version: CURRENT_PRIVACY },
    });
    expect(driver.errors).toEqual([]);
  });
}

test('a customer whose terms became outdated with the form open is not left with a raw error', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  const { actor: customer, account } = await customerOf(actors, shop, testInfo);
  const { page } = customer;
  await page.goto(`/d/${shop.slug}/pedir?c=p00-refill-1`);
  await expect(page.getByRole('radio', { name: /Casa/ })).toBeChecked();
  await patchDocument(`users/${account.uid}`, { terms: OLD, privacy: OLD });
  // As a new edition leaves it: never accepted, so no line of history for the current ones.
  await deleteDocument(`users/${account.uid}/acceptances/terms-${CURRENT_TERMS}`);
  await deleteDocument(`users/${account.uid}/acceptances/privacy-${CURRENT_PRIVACY}`);
  await button(page, ORDER_BUTTON).click();
  await expect(rawError(page)).toHaveCount(0);
  await expect(page.getByText('Enviando tu pedido…')).toHaveCount(0);
  // The send is refused and the account goes to read the new texts, not left on a dead form.
  await expect(page).toHaveURL(/\/aceptar-terminos$/);
  await page.screenshot({
    path: '.private/capturas-cierre-fase4/terminos-vencen-con-formulario-390.png',
    fullPage: true,
  });
  expect(await readDocument(`distributors/${shop.id}/liveOrders/${account.uid}`)).toBeNull();

  // Once accepted it is back on the same order, which now goes out.
  await page.getByRole('checkbox', { name: TERMS_BOX }).check();
  await page.getByRole('checkbox', { name: PRIVACY_BOX }).check();
  await button(page, 'Aceptar y continuar').click();
  await expect(page).toHaveURL(new RegExp(`/d/${shop.slug}/pedir\\?c=p00-refill-1$`));
  await button(page, ORDER_BUTTON).click();
  await expect(h1(page, 'Pedido enviado.')).toBeVisible();
});

// Found 2026-12-14, fixed the same day: with no order in hand the server only confirms the empty
// list of the local cache, and the screen waited for ever on "Cargando tu reparto".
test('a driver on the street with nothing in hand reloads, or comes back to the app, and the list returns', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  await approveShiftOf(shop, 'uno');
  const { page } = await actors.open(PHONE);
  const driverReads = await countFirestoreReads(page);
  await signInAs(page, shop.person('uno'), '/reparto');
  await expect(noOrders(page)).toBeVisible();
  // The first reload is the one that finds the empty list in the local cache.
  await freezeScreen(page);
  await expect(noOrders(page)).toBeVisible();
  await page.goto('/reparto/jornada');
  await page.goto('/reparto');
  await expect(noOrders(page)).toBeVisible();
  await lookAway(page, 'hidden');
  await lookAway(page, 'visible');

  // And it is alive, not only painted: an order of the shop shows up by itself. The text above
  // stayed from before looking away, so the new listener on the pending orders is waited for.
  await untilListening(driverReads, '"pending"');
  const { actor: customer } = await customerOf(actors, shop, testInfo);
  await sendOrderTo(customer.page, shop);
  await expect(pendingCards(page)).toHaveCount(1);
});
const noOrders = (page: Page) => page.getByText('No hay pedidos por tomar.');

const REFILL = 'Balón 10 kg Marca Flujo, recarga';

/** Opens the phone order of the central and puts two refills and the caller's data in it. */
async function startPhoneOrder(page: Page, shop: OwnDistributor, name: string): Promise<void> {
  await stubMapServices(page);
  await page.goto('/central/pedidos');
  await expect(page.getByText(/^Actualizado /)).toBeVisible();
  await button(page, 'Pedido por teléfono').click();
  await page.getByLabel('Nombre de quien llama').fill(name);
  await page.getByLabel('Celular').fill('900 000 073');
  await page.getByLabel('Dirección', { exact: true }).fill('Jr. Lista 12');
  await page.getByRole('button', { name: `Agregar ${REFILL}` }).click();
  await page
    .getByRole('group', { name: REFILL })
    .getByRole('button', { name: 'Agregar uno' })
    .click();
  await placePin(page, `${shop.plant.latitude}, ${shop.plant.longitude}`);
}

test('phone order: the window is left in the middle of the call, an offer starts meanwhile, and coming back keeps the form and prices it', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  const central = await staffOf(actors, shop, 'central', '/central');
  const { page } = central;
  await makeLookable(page);
  await page.reload();
  await startPhoneOrder(page, shop, 'Llamada Cambio');
  await expect(page.getByText('S/ 100.00').last()).toBeVisible();

  await lookAway(page, 'hidden');
  await publish(shop, 'o00');
  await lookAway(page, 'visible');
  // The form is as it was and the total reads the offer the caller can be told about.
  await expect(page.getByLabel('Nombre de quien llama')).toHaveValue('Llamada Cambio');
  await expect(page.getByLabel('Dirección', { exact: true })).toHaveValue('Jr. Lista 12');
  await expect(page.getByText('S/ 80.00').last()).toBeVisible();
  await page.screenshot({
    path: '.private/capturas-cierre-fase4/central-telefono-oferta-1440.png',
  });
  await page.getByLabel('Ya le avisé a la persona que sus datos se anotan.').check();
  await button(page, 'Registrar pedido').click();
  await expect(page.getByText(/^Registraste el pedido #/)).toBeVisible();
  const orderId = await findDocumentId(
    `distributors/${shop.id}/orderContacts`,
    'customerName',
    'Llamada Cambio',
  );
  expect(await readDocument(orderPath(shop, orderId ?? ''))).toMatchObject({ totalCents: 8000 });
  expect(central.errors).toEqual([]);
});

test('phone order: the promotions failed to load, the retry works once they can be read, and the total follows', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  await publish(shop, 'o00');
  await writeDocument(`distributors/${shop.id}/promotions/o05`, { title: 7 });
  const central = await staffOf(actors, shop, 'central', '/central');
  const { page } = central;
  await startPhoneOrder(page, shop, 'Llamada Reintento');
  await expect(page.getByRole('button', { name: 'Volver a cargar las promociones' })).toBeVisible();
  await expect(page.getByText('S/ 100.00').last()).toBeVisible();
  // Still broken: the retry says so and the form stays whole.
  await button(page, 'Volver a cargar las promociones').click();
  await expect(page.getByRole('button', { name: 'Volver a cargar las promociones' })).toBeVisible();
  await expect(page.getByLabel('Nombre de quien llama')).toHaveValue('Llamada Reintento');
  // The broken slot is fixed: the retry prices the offer.
  await deleteDocument(`distributors/${shop.id}/promotions/o05`);
  await button(page, 'Volver a cargar las promociones').click();
  await expect(page.getByText('S/ 80.00').last()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Volver a cargar las promociones' })).toHaveCount(
    0,
  );
  await page.getByLabel('Ya le avisé a la persona que sus datos se anotan.').check();
  await button(page, 'Registrar pedido').dblclick();
  await expect(page.getByText(/^Registraste el pedido #/)).toBeVisible();
  const orderId = await findDocumentId(
    `distributors/${shop.id}/orderContacts`,
    'customerName',
    'Llamada Reintento',
  );
  expect(await readDocument(orderPath(shop, orderId ?? ''))).toMatchObject({ totalCents: 8000 });
  expect(central.errors).toEqual([]);
});
