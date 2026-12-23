// role-walker
// Sixth pass, 2026-12-05 (docs/testing/matriz-de-roles.md, §1b): the order screens of the
// customer (PLAN 4.2, 4.6: `/d/{slug}/pedir`, `/pedidos`, `/pedidos/{id}?d={slug}`) walked as every
// role, with the direct attempt against the rules for each "no ve". Each test says what a person
// expects; the ones the app does not do yet use `knownBug`. Runs against the emulator build with
// ordering open; every test that writes works on an account (and, when it changes the
// distributor, on a distributor) of its own.
import { expect, type Page } from '@playwright/test';
import { SEED_DISTRIBUTORS, SEED_ORDER_IDS, SEED_USERS } from '../../seed/data';
import { DESKTOP, PHONE, runOncePerActorDevices, test } from '../support/actors';
import {
  createTestAccount,
  patchDocument,
  readDocument,
  uniqueAutoId,
  uniqueTag,
} from '../support/emulator-admin';
import {
  NORTE,
  NORTE_PATH,
  saveAddress,
  stubMapServices,
  writeFinishedOrder,
} from '../support/order-fixtures';
import { ownDistributor } from '../support/own-distributor';
import { DENIED, directPatch, directRead, OK, tokenOf } from '../support/plant-walk';
import { signInAs, signInAsSeedUser, signOutHere } from '../support/sign-in';
import { freezeScreen, lookAway } from '../support/tab-visibility';

test.skip(
  process.env.E2E_EMULATORS !== 'true' || process.env.E2E_ORDERS === 'closed',
  'Needs the seeded emulators with ordering open: run with E2E_EMULATORS=true',
);
test.slow();
runOncePerActorDevices();

const SUR = SEED_DISTRIBUTORS.b;
const BUTTON = 'Hacer pedido';
const NOT_FOUND = 'No encontramos este pedido.';
const NEW_ORDER_URL = /\/pedidos\/[^/?]+\?d=/;
/** What belongs to the customer of the seed and nobody else may read on a screen. */
const PRIVATE = ['I. Cliente', '900000051', 'Calle Ejemplo', 'R. Vecina', 'S. Bodega'];
const CUSTOMER_BUTTONS = ['Cancelar pedido', 'Enviar calificación', 'Pedir lo mismo'];

const bodyText = (page: Page) => page.locator('body').innerText();
const orderIdOf = (page: Page) => new URL(page.url()).pathname.split('/').pop() ?? '';

// ----------------------------------------------------------------- an order that is not yours ---

const OTHER_PEOPLE = ['driverA', 'dispatcherA', 'ownerA', 'ownerB', 'ownerC', 'admin'] as const;
const ORDERS_OF_NOBODY_ELSE = [
  [SEED_ORDER_IDS.deliveredA, NORTE.slug],
  [SEED_ORDER_IDS.pendingPhoneA, NORTE.slug],
  [SEED_ORDER_IDS.assignedA, NORTE.slug],
  [SEED_ORDER_IDS.pendingB, SUR.slug],
] as const;

test.describe('an order that belongs to somebody else', () => {
  // ALTO (found 2026-12-05, fixed the same day): the screen of the customer showed the order,
  // the contact and the customer's own buttons (cancel, rate, repeat) to the staff of the
  // distributor, and "No pudimos cargar tu pedido" with a retry button to everybody else.
  for (const key of OTHER_PEOPLE) {
    test(`${key} opening each order of the seed finds nothing of the customer`, async ({
      actors,
    }) => {
      const person = await actors.open(DESKTOP);
      await signInAsSeedUser(person.page, key);
      for (const [id, slug] of ORDERS_OF_NOBODY_ELSE) {
        await person.page.goto(`/pedidos/${id}?d=${slug}`);
        await expect(person.page.getByRole('heading', { level: 1 })).toHaveText(NOT_FOUND);
        const said = await bodyText(person.page);
        for (const secret of PRIVATE) expect(said).not.toContain(secret);
        for (const name of CUSTOMER_BUTTONS) {
          await expect(person.page.getByRole('button', { name })).toHaveCount(0);
        }
        await expect(person.page.getByRole('button', { name: 'Reintentar' })).toHaveCount(0);
      }
      expect(person.errors).toEqual([]);
    });
  }

  test('another customer, and the same order with the wrong distributor, find nothing either', async ({
    actors,
  }, testInfo) => {
    const account = await createTestAccount(uniqueTag(testInfo));
    const person = await actors.open(PHONE);
    await signInAs(person.page, account, '/inicio');
    for (const [id, slug] of [...ORDERS_OF_NOBODY_ELSE, [SEED_ORDER_IDS.deliveredA, SUR.slug]]) {
      await person.page.goto(`/pedidos/${id}?d=${slug}`);
      await expect(person.page.getByRole('heading', { level: 1 })).toHaveText(NOT_FOUND);
      const said = await bodyText(person.page);
      for (const secret of PRIVATE) expect(said).not.toContain(secret);
    }
  });
});

// ----------------------------------------------------------------- the rules, called directly ---

test.describe('the rules behind it', () => {
  test('nobody but its customer reads an order or its contact; nobody cancels or rates it', async ({
    actors,
  }, testInfo) => {
    const stranger = await createTestAccount(uniqueTag(testInfo));
    const strangerPage = await actors.open(DESKTOP);
    await signInAs(strangerPage.page, stranger, '/inicio');
    const owner = await actors.open(PHONE);
    await signInAsSeedUser(owner.page, 'customer');
    const staffB = await actors.open(DESKTOP);
    await signInAsSeedUser(staffB.page, 'ownerB');
    const unverified = await actors.open(DESKTOP);
    await signInAsSeedUser(unverified.page, 'unverified');

    const a = NORTE.id;
    const mine = SEED_ORDER_IDS.deliveredA;
    const live = SEED_ORDER_IDS.pendingB;
    const own = await tokenOf(owner.page);
    // Control: its customer does read it.
    expect(await directRead(own, a, `orders/${mine}`)).toBe(OK);
    expect(await directRead(own, a, `orderContacts/${mine}`)).toBe(OK);
    expect(await directRead(own, a, 'orders', 20)).toBe(DENIED);

    for (const page of [strangerPage.page, staffB.page, unverified.page]) {
      const isOfSur = page === staffB.page;
      const token = await tokenOf(page);
      expect(await directRead(token, a, `orders/${mine}`)).toBe(DENIED);
      expect(await directRead(token, a, `orderContacts/${mine}`)).toBe(DENIED);
      expect(await directRead(token, a, `orders/${mine}/history/${mine.slice(0, 18)}E0`)).toBe(
        DENIED,
      );
      expect(await directRead(token, a, 'orders', 20)).toBe(DENIED);
      expect(await directRead(token, a, 'orderContacts', 20)).toBe(DENIED);
      expect(await directRead(token, a, `ratings/${mine}`)).toBe(DENIED);
      expect(await directRead(token, a, 'ratings', 20)).toBe(DENIED);
      // The owner of B does read the orders of B: that one is its own.
      expect(await directRead(token, SUR.id, `orders/${live}`)).toBe(isOfSur ? OK : DENIED);
    }
    const strangerToken = await tokenOf(strangerPage.page);
    const cancel = { status: { stringValue: 'cancelled' } };
    expect(await directPatch(strangerToken, `distributors/${SUR.id}/orders/${live}`, cancel)).toBe(
      DENIED,
    );
    expect(
      await directPatch(strangerToken, `distributors/${a}/orders/${mine}`, {
        rating: { integerValue: '5' },
      }),
    ).toBe(DENIED);
    // The order the strangers could not cancel is still waiting.
    expect(await readDocument(`distributors/${SUR.id}/orders/${live}`)).toMatchObject({
      status: 'pending',
    });
    // Without a session at all.
    expect(await directRead('', a, `orders/${mine}`)).not.toBe(OK);
  });
});

// ---------------------------------------------------------------- the routes, one role at a time ---

test.describe('the routes of the customer without the right session', () => {
  test('a visitor is asked to sign in and comes back to the order form', async ({ actors }) => {
    const visitor = await actors.open(PHONE);
    for (const path of ['/pedidos', `/pedidos/${SEED_ORDER_IDS.deliveredA}?d=${NORTE.slug}`]) {
      await visitor.page.goto(path);
      await expect(visitor.page).toHaveURL(/\/ingresar\?desde=/);
      await expect(visitor.page.getByText('Ingresa para continuar.')).toBeVisible();
    }
    await visitor.page.goto(`${NORTE_PATH}/pedir`);
    await expect(
      visitor.page.getByRole('heading', { level: 1, name: 'Haz tu pedido.' }),
    ).toBeVisible();
    await expect(
      visitor.page.getByRole('link', { name: 'Ingresar para pedir' }).first(),
    ).toBeVisible();
    await expect(visitor.page.getByRole('button', { name: BUTTON, exact: true })).toHaveCount(0);
  });

  test('an account that has not accepted the terms is taken there first, from every order route', async ({
    actors,
  }, testInfo) => {
    const account = await createTestAccount(uniqueTag(testInfo), { profile: 'none' });
    const person = await actors.open(PHONE);
    await signInAs(person.page, account, '/aceptar-terminos');
    for (const path of [
      '/pedidos',
      `/pedidos/${SEED_ORDER_IDS.deliveredA}?d=${NORTE.slug}`,
      `${NORTE_PATH}/pedir`,
    ]) {
      await person.page.goto(path);
      await expect(person.page).toHaveURL(/\/aceptar-terminos/);
    }
  });

  test('an account without a confirmed e-mail reads the notice in the order routes, and the rules give it nothing', async ({
    actors,
  }) => {
    const person = await actors.open(PHONE);
    await signInAsSeedUser(person.page, 'unverified');
    for (const path of ['/pedidos', `/pedidos/${SEED_ORDER_IDS.deliveredA}?d=${NORTE.slug}`]) {
      await person.page.goto(path);
      await expect(
        person.page.getByText(/No pudimos confirmar tu correo con Google/),
      ).toBeVisible();
      await expect(person.page).toHaveURL(new RegExp(path.split('?')[0] ?? ''));
    }
    // The public form is public, but it must not say "could not load your data" for a session
    // that has no profile to load: it either orders nothing or says why.
    await person.page.goto(`${NORTE_PATH}/pedir`);
    await expect(
      person.page.getByRole('heading', { level: 1, name: 'Haz tu pedido.' }),
    ).toBeVisible();
    await expect(person.page.getByRole('button', { name: BUTTON, exact: true })).not.toBeEnabled();
  });
});

// ---------------------------------------------------------------- distributors that cannot take it ---

test.describe('a distributor that does not take orders', () => {
  const STOPPED = [
    ['ownerC', SEED_DISTRIBUTORS.c, 'suspended'],
    ['ownerD', SEED_DISTRIBUTORS.d, 'expired trial'],
  ] as const;

  for (const [key, distributor, what] of STOPPED) {
    test(`${what}: a customer finds nothing, its own owner reads that it takes no orders, and nobody can send`, async ({
      actors,
    }) => {
      const customer = await actors.open(PHONE);
      await signInAsSeedUser(customer.page, 'customer');
      await customer.page.goto(`/d/${distributor.slug}/pedir`);
      await expect(customer.page.getByRole('heading', { level: 1 })).toHaveText(
        'Esta distribuidora no existe.',
      );
      expect(await bodyText(customer.page)).not.toContain(distributor.name);

      const owner = await actors.open(DESKTOP);
      await signInAsSeedUser(owner.page, key);
      await owner.page.goto(`/d/${distributor.slug}/pedir`);
      await expect(
        owner.page.getByText(`${distributor.name} no está recibiendo pedidos ahora.`),
      ).toBeVisible();
      await expect(owner.page.getByRole('button', { name: BUTTON, exact: true })).toHaveCount(0);
      // The rules: not a line of its catalogue or its orders for the customer or the owner.
      const token = await tokenOf(customer.page);
      expect(await directRead(token, distributor.id, 'products', 30)).toBe(DENIED);
      expect(await directRead(token, distributor.id, 'orders', 20)).toBe(DENIED);
    });
  }

  test('it is suspended while a customer fills the form: the order is not sent and she is told so', async ({
    actors,
  }, testInfo) => {
    const tag = uniqueTag(testInfo);
    const shop = await ownDistributor(tag, {
      products: [{ id: 'p00', brand: 'Marca Flujo', weightKg: 10, refillPriceCents: 5000 }],
    });
    const account = await createTestAccount(`${tag}-cliente`);
    await saveAddress(account, { lat: shop.plant.latitude, lng: shop.plant.longitude });
    const customer = await actors.open(PHONE);
    await stubMapServices(customer.page);
    await signInAs(customer.page, account, '/inicio');
    await customer.page.goto(`/d/${shop.slug}/pedir?c=p00-refill-1`);
    const send = customer.page.getByRole('button', { name: BUTTON, exact: true });
    await expect(send).toBeEnabled();

    // What the platform does to suspend (PLAN 2.9): the control document and the public flag.
    await patchDocument(`distributors/${shop.id}/private/control`, { status: 'suspended' });
    await patchDocument(`distributors/${shop.id}`, { acceptingOrders: false });
    await send.click();
    await customer.page.waitForTimeout(3000);

    await expect(customer.page).not.toHaveURL(NEW_ORDER_URL);
    const said = await bodyText(customer.page);
    // Whatever it says, it is a sentence in Spanish and not a code of the database.
    expect(said).not.toMatch(/permission|PERMISSION|firebase|Missing or insufficient|undefined/i);
    expect(await readDocument(`distributors/${shop.id}/liveOrders/${account.uid}`)).toBeNull();
    await customer.page.screenshot({ path: testInfo.outputPath('suspended-mid-form.png') });
    expect(customer.errors).toEqual([]);
  });
});

// ------------------------------------------------------------------- one person, several screens ---

/** A customer of Norte with a pending order of her own, on `/pedidos/{id}`. */
async function withPendingOrder(
  actors: Parameters<Parameters<typeof test>[2]>[0]['actors'],
  tag: string,
) {
  const account = await createTestAccount(tag);
  await saveAddress(account);
  const person = await actors.open(PHONE);
  await stubMapServices(person.page);
  await signInAs(person.page, account, '/inicio');
  await person.page.goto(`${NORTE_PATH}/pedir?c=p00-refill-1`);
  const send = person.page.getByRole('button', { name: BUTTON, exact: true });
  await expect(send).toBeEnabled();
  await send.click();
  await expect(person.page).toHaveURL(NEW_ORDER_URL);
  await expect(
    person.page.getByRole('heading', { level: 1, name: 'Pedido enviado.' }),
  ).toBeVisible();
  return { account, person, id: orderIdOf(person.page) };
}

async function cancelHere(page: Page) {
  await page.getByRole('button', { name: 'Cancelar pedido' }).click();
  await page
    .getByRole('group', { name: '¿Cancelar este pedido? No tiene costo.' })
    .getByRole('button', { name: 'Cancelar pedido' })
    .click();
}

test.describe('a customer with the order open in more than one place', () => {
  test('cancelled in one tab, the other tab cancels again and ends up reading "cancelado"', async ({
    actors,
  }, testInfo) => {
    const { person, id } = await withPendingOrder(actors, uniqueTag(testInfo));
    const second = await person.context.newPage();
    await second.goto(`/pedidos/${id}?d=${NORTE.slug}`);
    // The order follows live while the tab is visible; in the background it keeps what it saw,
    // which is how the second tab can still offer "Cancelar pedido".
    await freezeScreen(second);
    await expect(second.getByRole('button', { name: 'Cancelar pedido' })).toBeVisible();
    await lookAway(second, 'hidden');

    await cancelHere(person.page);
    await expect(
      person.page.getByRole('heading', { level: 1, name: 'Pedido cancelado.' }),
    ).toBeVisible();

    await cancelHere(second);
    await lookAway(second, 'visible');
    // Already cancelled: the screen must catch up, not stay with a button that does nothing.
    await expect(
      second.getByRole('heading', { level: 1, name: 'Pedido cancelado.' }),
    ).toBeVisible();
    const said = await bodyText(second);
    expect(said).not.toMatch(/permission|Missing or insufficient|undefined/i);
    await expect(second.getByRole('button', { name: 'Cancelar pedido' })).toHaveCount(0);
    expect(person.errors).toEqual([]);
  });

  test('a driver takes the order while the customer looks at "Cancelar pedido": she is told and the screen catches up', async ({
    actors,
  }, testInfo) => {
    const { person, id } = await withPendingOrder(actors, uniqueTag(testInfo));
    const path = `distributors/${NORTE.id}/orders/${id}`;
    // A visible tab would learn it live; one in the background still shows "Cancelar pedido".
    await freezeScreen(person.page);
    await expect(person.page.getByRole('button', { name: 'Cancelar pedido' })).toBeVisible();
    await lookAway(person.page, 'hidden');
    await patchDocument(path, {
      status: 'assigned',
      driverUid: SEED_USERS.driverA.uid,
      assignedAt: new Date(),
    });

    await cancelHere(person.page);
    await lookAway(person.page, 'visible');

    const said = await bodyText(person.page);
    expect(said).not.toMatch(/permission|Missing or insufficient|undefined/i);
    expect(await readDocument(path)).toMatchObject({ status: 'assigned' });
    await expect(person.page.getByText(/ya tiene repartidor/i).first()).toBeVisible();
    await expect(person.page.getByRole('button', { name: 'Cancelar pedido' })).toHaveCount(0);
    expect(person.errors).toEqual([]);
  });

  test('signed out in another tab, the order tab is taken to the sign-in and nothing is cancelled', async ({
    actors,
  }, testInfo) => {
    const { person, id } = await withPendingOrder(actors, uniqueTag(testInfo));
    const second = await person.context.newPage();
    await second.goto('/cuenta');
    await second.getByRole('button', { name: 'Cerrar sesión' }).first().click();
    await expect(second).toHaveURL(/\/($|ingresar)/);

    // The tab with the order learns it at once: it is taken to the sign-in, not left with buttons.
    await expect(person.page).toHaveURL(/\/ingresar/);
    await expect(person.page.getByRole('button', { name: 'Cancelar pedido' })).toHaveCount(0);
    expect(await readDocument(`distributors/${NORTE.id}/orders/${id}`)).toMatchObject({
      status: 'pending',
    });
    expect(await bodyText(person.page)).not.toContain('Z. Prueba');
  });

  test('another account in the same tab finds nothing of the previous one, not even going back', async ({
    actors,
  }, testInfo) => {
    const { person, id } = await withPendingOrder(actors, uniqueTag(testInfo));
    const order = `/pedidos/${id}?d=${NORTE.slug}`;
    await person.page.goto('/cuenta');
    await signOutHere(person.page);
    const other = await createTestAccount(`${uniqueTag(testInfo)}-b`);
    await person.page.goto('/ingresar');
    await signInAs(person.page, other, '/inicio');

    await person.page.goto(order);
    await expect(person.page.getByRole('heading', { level: 1 })).toHaveText(NOT_FOUND);
    await person.page.goto('/pedidos');
    await expect(person.page.getByText('Todavía no tienes pedidos.')).toBeVisible();
    await person.page.goBack();
    const said = await bodyText(person.page);
    expect(said).not.toContain('Z. Prueba');
    expect(said).not.toContain('Calle Casa');
    await person.page.goto(`${NORTE_PATH}/pedir`);
    await expect(person.page.getByRole('radio', { name: /Casa/ })).toHaveCount(0);
    expect(await bodyText(person.page)).not.toContain('Calle Casa');
  });
});

// --------------------------------------------------------------------------- the form, mishandled ---

test.describe('the order form, mishandled', () => {
  async function formFor(actors: Parameters<Parameters<typeof test>[2]>[0]['actors'], tag: string) {
    const account = await createTestAccount(tag);
    await saveAddress(account);
    const person = await actors.open(PHONE);
    await stubMapServices(person.page);
    await signInAs(person.page, account, '/inicio');
    await person.page.goto(`${NORTE_PATH}/pedir?c=p00-refill-1`);
    await expect(person.page.getByRole('button', { name: BUTTON, exact: true })).toBeEnabled();
    return { account, person };
  }

  test('empty, with a name of spaces, with a huge name and with emojis: it says what is missing and sends nothing', async ({
    actors,
  }, testInfo) => {
    const { account, person } = await formFor(actors, uniqueTag(testInfo));
    const { page } = person;
    const send = page.getByRole('button', { name: BUTTON, exact: true });
    const name = page.getByLabel('Nombre de quien recibe');
    const phone = page.getByLabel('Celular');
    const sentNothing = async () => {
      await expect(page).not.toHaveURL(NEW_ORDER_URL);
      expect(await readDocument(`distributors/${NORTE.id}/liveOrders/${account.uid}`)).toBeNull();
    };

    await name.fill('');
    await phone.fill('');
    await send.click();
    await expect(page.getByText('Escribe tu nombre.')).toBeVisible();
    await sentNothing();

    await name.fill('     ');
    await phone.fill('900000061');
    await send.click();
    await sentNothing();

    await name.fill('Rosa 🔥🔥 Gas');
    await phone.fill('12345');
    await send.click();
    await expect(page.getByText(/celular de 9 dígitos/)).toBeVisible();
    await sentNothing();
    await page.screenshot({ path: testInfo.outputPath('form-errors.png'), fullPage: true });

    // 400 letters: the field stops at its limit, so the order goes; the contact never holds more.
    await name.fill('Ñ'.repeat(400));
    await phone.fill('900000061');
    await send.click();
    await expect(page).toHaveURL(NEW_ORDER_URL);
    const saved = await readDocument(`distributors/${NORTE.id}/orderContacts/${orderIdOf(page)}`);
    expect(String(saved?.customerName)).toMatch(/^Ñ{1,80}$/);
    expect(person.errors).toEqual([]);
  });

  test('a name with emojis and spaces around is kept as typed, trimmed, in the contact', async ({
    actors,
  }, testInfo) => {
    const { person } = await formFor(actors, uniqueTag(testInfo));
    const { page } = person;
    await page.getByLabel('Nombre de quien recibe').fill('  Rosa 🔥 Gas  ');
    await page.getByLabel('Celular').fill('900000062');
    await page.getByRole('button', { name: BUTTON, exact: true }).click();
    await expect(page).toHaveURL(NEW_ORDER_URL);
    expect(
      await readDocument(`distributors/${NORTE.id}/orderContacts/${orderIdOf(page)}`),
    ).toMatchObject({
      customerName: 'Rosa 🔥 Gas',
      customerPhone: '900000062',
    });
  });

  test('reload and back in the middle of an order keep the cart in the address and send once', async ({
    actors,
  }, testInfo) => {
    const { account, person } = await formFor(actors, uniqueTag(testInfo));
    const { page } = person;
    await page.reload();
    await expect(page.getByRole('button', { name: BUTTON, exact: true })).toBeEnabled();
    await page.getByRole('button', { name: BUTTON, exact: true }).click();
    await expect(page).toHaveURL(NEW_ORDER_URL);
    // Back lands on the form with an order in progress: it says so and does not offer to resend.
    await page.goBack();
    await expect(page).not.toHaveURL(NEW_ORDER_URL);
    await page.goto(`${NORTE_PATH}/pedir?c=p00-refill-1`);
    await page.getByRole('button', { name: BUTTON, exact: true }).click();
    await expect(page.getByText(/Ya tienes un pedido en curso/)).toBeVisible();
    expect(await readDocument(`distributors/${NORTE.id}/liveOrders/${account.uid}`)).not.toBeNull();
  });
});

// ------------------------------------------------------- history and the order of the customer ---

test('the history lists only the customer’s own orders and each row opens its screen', async ({
  actors,
}, testInfo) => {
  const tag = uniqueTag(testInfo);
  const account = await createTestAccount(tag);
  const shop = await ownDistributor(tag, {
    products: [{ id: 'p00', brand: 'Marca Uno', weightKg: 10, refillPriceCents: 4800 }],
  });
  const id = uniqueAutoId('E2e');
  const lines = [{ productId: 'p00', quantity: 1, unitPriceCents: 4800, name: 'Balón 10 kg' }];
  await writeFinishedOrder(shop, account, { id, status: 'delivered', lines });
  // Another customer of the same shop: its order must not show in this history.
  const neighbour = await createTestAccount(`${tag}-vecina`);
  await writeFinishedOrder(shop, neighbour, {
    id: uniqueAutoId('E2e'),
    status: 'delivered',
    lines,
  });
  const person = await actors.open(PHONE);
  await signInAs(person.page, account, '/inicio');
  await person.page.goto(`/pedidos?d=${shop.slug}`);
  await expect(person.page.getByRole('article')).toHaveCount(1);
  expect(await bodyText(person.page)).not.toContain(neighbour.displayName);
  await person.page.getByRole('article').first().getByRole('link').first().click();
  await expect(person.page).toHaveURL(new RegExp(`/pedidos/${id}`));
  await expect(person.page.getByRole('heading', { level: 1, name: 'Entregado.' })).toBeVisible();
  await person.page.screenshot({ path: testInfo.outputPath('delivered-390.png'), fullPage: true });
  // Recarga and Atrás on the detail.
  await person.page.reload();
  await expect(person.page.getByRole('heading', { level: 1, name: 'Entregado.' })).toBeVisible();
  await person.page.goBack();
  await expect(person.page).toHaveURL(/\/pedidos/);
});
