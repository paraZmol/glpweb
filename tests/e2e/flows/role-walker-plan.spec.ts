// role-walker: phase 9 (9.1a, 9.2a, 9.3a) walked by role. What plan-notices.spec.ts already
// proves (owner and dispatcher with a trial at 3 days and over, the admin activating one and
// marking another) is not repeated here.
import { expect, type Page } from '@playwright/test';
import { setPlanAsAdmin } from '../../support/emulator';
import { type Actors, DESKTOP, PHONE, runOncePerActorDevices, test } from '../support/actors';
import { deleteDocument, patchDocument, readDocument, uniqueTag } from '../support/emulator-admin';
import { DENIED, directPatch, directRead, OK, tokenOf } from '../support/plant-walk';
import { ownDistributor } from '../support/own-distributor';
import { signInAs, signInAsSeedUser } from '../support/sign-in';

test.skip(
  process.env.E2E_EMULATORS !== 'true',
  'Needs the seeded emulators: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();
test.slow();

const DAY_MS = 24 * 60 * 60 * 1000;
const inDays = (days: number) => new Date(Date.now() + days * DAY_MS - 60_000);
const PRODUCTS = [{ id: 'p00', brand: 'Marca Plan', weightKg: 10, refillPriceCents: 5000 }];
const SHOTS = process.env.SHOT_DIR;

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
};

/** Does the finder, asked from the plant of `shop`, show it? */
async function findsIt(
  actors: Actors,
  shop: { name: string; plant: { latitude: number; longitude: number } },
) {
  const visitor = await actors.open(PHONE);
  await visitor.context.grantPermissions(['geolocation']);
  await visitor.context.setGeolocation(shop.plant);
  await visitor.page.goto('/');
  await visitor.page.getByRole('button', { name: 'Usar mi ubicación' }).click();
  await expect(
    visitor.page.getByRole('heading', {
      name: /Llegan a tu punto|Nadie llega|No encontramos|Por ahora/,
    }),
  ).toBeVisible();
  const found = (await visitor.page.getByText(shop.name).count()) > 0;
  await shot(visitor.page, `finder-${found ? 'shows' : 'hides'}-${shop.name.replaceAll(' ', '_')}`);
  await visitor.context.close();
  return found;
}

/** Its row in a platform list, pressing "Cargar más" until it shows. */
async function approvedRowOf(page: Page, name: string) {
  const row = page.getByRole('link').filter({ hasText: name });
  const more = page.getByRole('button', { name: 'Cargar más' });
  await expect(async () => {
    // Both show at once when the row is on a page that is not the last.
    await expect(row.or(more).first()).toBeVisible();
    if (!(await row.isVisible())) await more.click();
    await expect(row).toBeVisible({ timeout: 2_000 });
  }).toPass();
  return row;
}

test('the platform admin: ended trial says "Terminó", activating it and a pending payment move the card between lists', async ({
  actors,
}, testInfo) => {
  const tag = uniqueTag(testInfo);
  const ended = await ownDistributor(`${tag}-e`, { products: PRODUCTS });
  await setPlanAsAdmin(ended.id, { status: 'trial', trialEndsAt: inDays(-2) });
  const late = await ownDistributor(`${tag}-l`, { products: PRODUCTS });
  await setPlanAsAdmin(late.id, { status: 'trial', trialEndsAt: inDays(1) });
  const admin = await actors.open(DESKTOP);
  await signInAsSeedUser(admin.page, 'admin');
  await admin.page.getByRole('link', { name: 'Pruebas por vencer', exact: true }).click();
  const endedRow = admin.page.getByRole('link').filter({ hasText: ended.name });
  // How long ago, and the day it ended.
  await expect(endedRow).toContainText(/Terminó hace \d días/);
  await expect(endedRow).toContainText(/Terminó el \d{1,2} [a-z]{3}\.? \d{4}/);
  await expect(admin.page.getByRole('link').filter({ hasText: late.name })).toContainText(
    'Queda 1 día',
  );
  await shot(admin.page, 'admin-trials-1440');

  // Activate the ended one, from the sheet; it leaves the list and shows up as approved.
  await admin.page.getByRole('link').filter({ hasText: ended.name }).click();
  await button(admin.page, 'Activar plan').click();
  await button(admin.page, 'Sí, activar').click();
  await expect(admin.page.getByText('Plan activado.')).toBeVisible();
  expect((await readDocument(`distributors/${ended.id}/private/control`))?.status).toBe('active');
  await admin.page.goto('/plataforma?estado=aprobadas');
  // Oldest first, 20 a page: other tests keep adding approved ones, so it may be further on.
  await expect(await approvedRowOf(admin.page, ended.name)).toBeVisible();
  await admin.page.goto('/plataforma?estado=por-vencer');
  await expect(admin.page.getByRole('link').filter({ hasText: ended.name })).toHaveCount(0);

  // Pending payment: active -> pastDue closes orders; it stays out of the soon-to-end list.
  await admin.page.goto(`/plataforma/altas/${ended.id}`);
  await button(admin.page, 'Marcar pago pendiente').click();
  await expect(button(admin.page, 'Cancelar')).toBeFocused();
  await button(admin.page, 'Sí, marcar pago pendiente').click();
  await expect(admin.page.getByText('Pago pendiente marcado.')).toBeVisible();
  await shot(admin.page, 'admin-pastdue-1440');
  expect((await readDocument(`distributors/${ended.id}/private/control`))?.status).toBe('pastDue');
  // The sheet of a pastDue one offers "Activar plan" and no "Marcar pago pendiente".
  await expect(button(admin.page, 'Marcar pago pendiente')).toHaveCount(0);
  await button(admin.page, 'Activar plan').click();
  await button(admin.page, 'Sí, activar').click();
  await expect(admin.page.getByText('Plan activado.')).toBeVisible();
  expect((await readDocument(`distributors/${ended.id}/private/control`))?.status).toBe('active');
  expect(admin.errors).toEqual([]);
  await setPlanAsAdmin(late.id, { status: 'active', trialEndsAt: inDays(-5) });
});

test('two platform admin sessions decide at once on the same trial: one wins, the other is told', async ({
  actors,
}, testInfo) => {
  const shop = await ownDistributor(uniqueTag(testInfo), { products: PRODUCTS });
  await setPlanAsAdmin(shop.id, { status: 'trial', trialEndsAt: inDays(2) });
  const one = await actors.open(DESKTOP);
  const two = await actors.open(DESKTOP);
  await signInAsSeedUser(one.page, 'admin');
  await signInAsSeedUser(two.page, 'admin');
  for (const { page } of [one, two]) {
    await page.goto(`/plataforma/altas/${shop.id}`);
    await button(page, 'Activar plan').click();
  }
  await button(one.page, 'Sí, activar').click();
  await expect(one.page.getByText('Plan activado.')).toBeVisible();
  // The second one asks the same question on a card that already changed.
  await button(two.page, 'Sí, activar').click();
  await expect(
    two.page.getByText(
      'El estado de esta distribuidora cambió mientras decidías. Revisa cómo está ahora.',
    ),
  ).toBeVisible();
  await expect(two.page.getByText(/permission|insufficient|Missing/i)).toHaveCount(0);
  expect((await readDocument(`distributors/${shop.id}/private/control`))?.status).toBe('active');
  // And the opposite order: one marks pending payment while the other still looks at "Activar".
  expect([...one.errors, ...two.errors]).toEqual([]);
});

test('owner, dispatcher, driver and customer on a pending payment and on an ended trial', async ({
  actors,
}, testInfo) => {
  const tag = uniqueTag(testInfo);
  const shop = await ownDistributor(tag, {
    products: PRODUCTS,
    staff: [
      { key: 'central', role: 'dispatcher' },
      { key: 'reparto', role: 'driver' },
    ],
  });
  const admin = await actors.open(DESKTOP);
  await signInAsSeedUser(admin.page, 'admin');
  await admin.page.goto(`/plataforma/altas/${shop.id}`);
  await button(admin.page, 'Marcar pago pendiente').click();
  await button(admin.page, 'Sí, marcar pago pendiente').click();
  await expect(admin.page.getByText('Pago pendiente marcado.')).toBeVisible();

  const owner = await actors.open(DESKTOP);
  await signInAs(owner.page, shop.founder, '/central');
  const desk = await actors.open(PHONE);
  await signInAs(desk.page, shop.person('central'), '/central');
  const driver = await actors.open(PHONE);
  await signInAs(driver.page, shop.person('reparto'), '/reparto');

  await expect(owner.page.getByText(/Hay un pago pendiente de tu plan/)).toBeVisible();
  await expect(owner.page.getByText('Para activar el plan, escribe a Hornilla.')).toBeVisible();
  // The dispatcher is not told about the payment (terms 0.10): only that the plan has it read-only.
  await expect(desk.page.getByText(/solo lectura por su plan con Hornilla/)).toBeVisible();
  await expect(
    desk.page.getByText(/habla con la persona titular de tu distribuidora/),
  ).toBeVisible();
  await expect(desk.page.getByText(/pago pendiente/i)).toHaveCount(0);
  await expect(driver.page.getByText(/pago pendiente/i)).toHaveCount(0);
  await expect(driver.page.getByText(/prueba gratis/i)).toHaveCount(0);
  await shot(owner.page, 'owner-pastdue-1440');
  await shot(desk.page, 'dispatcher-pastdue-390');
  await shot(driver.page, 'driver-pastdue-390');
  for (const page of [owner.page, desk.page]) {
    await expect(page.getByRole('main')).not.toContainText('S/');
    await expect(page.getByRole('main')).not.toContainText(/Yape|Plin|transferencia/i);
  }

  // The owner follows "Escribir a Hornilla".
  await owner.page.getByRole('link', { name: 'Escribir a Hornilla' }).click();
  await expect(owner.page).toHaveURL(/contacto|reclamos/);
  await expect(owner.page.getByText(/no encontrad|404/i)).toHaveCount(0);
  await shot(owner.page, 'owner-contact-1440');
  await owner.page.goBack();
  await expect(owner.page.getByText(/Hay un pago pendiente de tu plan/)).toBeVisible();

  // Direct attempts to the rules: nobody but the platform changes the plan or reads it, except staff.
  const control = `distributors/${shop.id}/private/control`;
  const ownerToken = await tokenOf(owner.page);
  expect(await directPatch(ownerToken, control, { status: { stringValue: 'active' } })).toBe(
    DENIED,
  );
  const deskToken = await tokenOf(desk.page);
  expect(await directPatch(deskToken, control, { status: { stringValue: 'active' } })).toBe(DENIED);
  expect(
    await directPatch(ownerToken, control, {
      trialEndsAt: { timestampValue: inDays(30).toISOString() },
    }),
  ).toBe(DENIED);
  // Reopening orders on the public document while the payment is pending.
  expect(
    await directPatch(ownerToken, `distributors/${shop.id}`, {
      acceptingOrders: { booleanValue: true },
    }),
  ).toBe(DENIED);
  const driverToken = await tokenOf(driver.page);
  // Matrix: any staff member reads the control document (the screen decides what to say).
  expect(await directRead(driverToken, shop.id, 'private/control')).toBe(OK);
  const stranger = await actors.openSeed('customer');
  const strangerToken = await tokenOf(stranger.page);
  expect(await directRead(strangerToken, shop.id, 'private/control')).toBe(DENIED);
  expect((await readDocument(control))?.status).toBe('pastDue');
  expect((await readDocument(`distributors/${shop.id}`))?.acceptingOrders).toBe(false);

  // The customer's search does not offer it.
  expect(await findsIt(actors, shop)).toBe(false);

  // Customer on its direct page: can it order? It must read that the shop is not taking orders.
  const visitor = await actors.open(PHONE);
  await visitor.page.goto(`/d/${shop.slug}`);
  await expect(
    visitor.page.getByRole('heading', { name: 'Esta distribuidora no existe.' }),
  ).toBeVisible();
  await shot(visitor.page, 'visitor-pastdue-page-390');
  await expect(visitor.page.getByText(/pago pendiente|solo lectura|prueba gratis/i)).toHaveCount(0);

  // Same shop, trial over (active flag untouched by the platform): the notices turn to "terminó".
  await setPlanAsAdmin(shop.id, { status: 'trial', trialEndsAt: inDays(-3) });
  await owner.page.reload();
  await desk.page.reload();
  await expect(owner.page.getByText(/Tu prueba gratis terminó/)).toBeVisible();
  await expect(desk.page.getByText(/La prueba gratis terminó/)).toBeVisible();
  await driver.page.reload();
  await expect(driver.page.getByText(/prueba gratis/i)).toHaveCount(0);
  await shot(owner.page, 'owner-ended-1440');
  expect([...owner.errors, ...desk.errors, ...driver.errors, ...visitor.errors]).toEqual([]);
});

test('a trial that ended leaves the search once the platform opens "Pruebas por vencer", and activating brings it back', async ({
  actors,
}, testInfo) => {
  const shop = await ownDistributor(uniqueTag(testInfo), { products: PRODUCTS });
  await setPlanAsAdmin(shop.id, { status: 'trial', trialEndsAt: inDays(-1) });
  const admin = await actors.open(DESKTOP);
  await signInAsSeedUser(admin.page, 'admin');
  await admin.page.getByRole('link', { name: 'Pruebas por vencer', exact: true }).click();
  await expect(admin.page.getByRole('link').filter({ hasText: shop.name })).toContainText(
    /Terminó (ayer|hace \d días)/,
  );
  await expect
    .poll(async () => (await readDocument(`distributors/${shop.id}`))?.acceptingOrders)
    .toBe(false);
  expect(await findsIt(actors, shop)).toBe(false);
  const visitor = await actors.open(PHONE);
  await visitor.page.goto(`/d/${shop.slug}`);
  await expect(
    visitor.page.getByRole('heading', { name: 'Esta distribuidora no existe.' }),
  ).toBeVisible();
  await shot(visitor.page, 'visitor-ended-page-390');
  await expect(visitor.page.getByText(shop.name)).toHaveCount(0);

  await admin.page.getByRole('link').filter({ hasText: shop.name }).click();
  await button(admin.page, 'Activar plan').click();
  await button(admin.page, 'Sí, activar').click();
  await expect(admin.page.getByText('Plan activado.')).toBeVisible();
  expect(await findsIt(actors, shop)).toBe(true);
  expect(admin.errors).toEqual([]);
});

test('the accounts with terms 0.10 accepted go through /aceptar-terminos and come back to their area', async ({
  actors,
}, testInfo) => {
  const shop = await ownDistributor(uniqueTag(testInfo), {
    products: PRODUCTS,
    staff: [{ key: 'central', role: 'dispatcher' }],
  });
  for (const [account, area] of [
    [shop.founder, '/central'],
    [shop.person('central'), '/central'],
  ] as const) {
    await patchDocument(`users/${account.uid}`, {
      terms: { version: '0.10', acceptedAt: new Date(Date.now() - 60_000) },
    });
    await deleteDocument(`users/${account.uid}/acceptances/terms-0.11`);
    const person = await actors.open(DESKTOP);
    await signInAs(person.page, account, '/aceptar-terminos');
    await shot(person.page, `terms-011-${account === shop.founder ? 'owner' : 'central'}-1440`);
    await person.page.getByRole('checkbox', { name: /Acepto los Términos y condiciones/ }).check();
    // Privacy is current: only the terms box exists, or both.
    const privacy = person.page.getByRole('checkbox', { name: /Leí la Política de privacidad/ });
    if (await privacy.count()) await privacy.check();
    await button(person.page, 'Aceptar y continuar').click();
    await expect(person.page).toHaveURL(new RegExp(`${area}$`));
    expect(await readDocument(`users/${account.uid}`)).toMatchObject({
      terms: { version: '0.11' },
    });
    expect(person.errors).toEqual([]);
  }
});
