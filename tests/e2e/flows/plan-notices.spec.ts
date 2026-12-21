import { expect, type Page } from '@playwright/test';
import { setPlanAsAdmin } from '../../support/emulator';
import { DESKTOP, PHONE, runOncePerActorDevices, test } from '../support/actors';
import { readDocument, uniqueTag } from '../support/emulator-admin';
import { ownDistributor } from '../support/own-distributor';
import { signInAs, signInAsSeedUser } from '../support/sign-in';

test.skip(
  process.env.E2E_EMULATORS !== 'true',
  'Needs the seeded emulators: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();
// Each actor loads the app cold, after a distributor of its own is written.
test.slow();

const DAY_MS = 24 * 60 * 60 * 1000;
/** A minute short of `days` whole days: the screens round the days left up. */
const inDays = (days: number) => new Date(Date.now() + days * DAY_MS - 60_000);
const PRODUCTS = [{ id: 'p00', brand: 'Marca Plan', weightKg: 10, refillPriceCents: 5000 }];

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const notice = (page: Page) => page.getByRole('region', { name: 'Aviso de tu plan' });

// PLAN 9.1a and 9.2a: the platform admin finds a trial about to end, activates it, and marks
// another distributor with a pending payment.
test('the platform admin activates a trial that ends soon and marks another with a pending payment', async ({
  actors,
}, testInfo) => {
  const tag = uniqueTag(testInfo);
  const ending = await ownDistributor(`${tag}-a`, { products: PRODUCTS });
  await setPlanAsAdmin(ending.id, { status: 'trial', trialEndsAt: inDays(3) });
  const paying = await ownDistributor(`${tag}-b`, { products: PRODUCTS });
  const admin = await actors.open(DESKTOP);
  await signInAsSeedUser(admin.page, 'admin');

  await admin.page.getByRole('link', { name: 'Pruebas por vencer', exact: true }).click();
  await expect(admin.page.getByRole('heading', { level: 1 })).toHaveText('Pruebas por vencer.');
  const row = admin.page.getByRole('link').filter({ hasText: ending.name });
  await expect(row).toContainText('Quedan 3 días');
  await row.click();
  await button(admin.page, 'Activar plan').click();
  await button(admin.page, 'Sí, activar').click();

  await expect(admin.page.getByText('Plan activado.')).toBeVisible();
  await expect(row).toHaveCount(0);
  expect((await readDocument(`distributors/${ending.id}/private/control`))?.status).toBe('active');

  await admin.page.goto(`/plataforma/altas/${paying.id}`);
  await button(admin.page, 'Marcar pago pendiente').click();
  // A delicate question starts on the safe answer.
  await expect(button(admin.page, 'Cancelar')).toBeFocused();
  await button(admin.page, 'Sí, marcar pago pendiente').click();

  await expect(admin.page.getByText('Pago pendiente marcado.')).toBeVisible();
  await expect(button(admin.page, 'Activar plan')).toBeVisible();
  expect((await readDocument(`distributors/${paying.id}/private/control`))?.status).toBe('pastDue');
  expect((await readDocument(`distributors/${paying.id}`))?.acceptingOrders).toBe(false);
  expect(admin.errors).toEqual([]);
});

// PLAN 9.3a: the owner is sent to Hornilla, the dispatcher to the owner; no amounts anywhere.
test('the owner and the dispatcher see the trial ending in 3 days, then that it is over and read-only', async ({
  actors,
}, testInfo) => {
  const shop = await ownDistributor(uniqueTag(testInfo), {
    products: PRODUCTS,
    staff: [{ key: 'central', role: 'dispatcher' }],
  });
  await setPlanAsAdmin(shop.id, { status: 'trial', trialEndsAt: inDays(3) });
  const owner = await actors.open(DESKTOP);
  await signInAs(owner.page, shop.founder, '/central');
  const dispatcher = await actors.open(PHONE);
  await signInAs(dispatcher.page, shop.person('central'), '/central');

  // The notice says the day, what happens then and whom to ask; no chip counts the days twice.
  for (const page of [owner.page, dispatcher.page]) {
    await expect(notice(page)).toBeVisible();
    await expect(page.getByText(/^Prueba gratis · quedan/)).toHaveCount(0);
  }
  // The notice says the day the trial ends, and that the shop then leaves the search and its link.
  const ownerNotice = notice(owner.page);
  await expect(
    ownerNotice.getByText(/^Tu prueba gratis termina el \d{1,2} de [a-z]+ de \d{4}\.$/),
  ).toBeVisible();
  await expect(ownerNotice).toContainText(
    'Cuando termine, tu distribuidora queda en solo lectura:',
  );
  await expect(ownerNotice.getByRole('listitem')).toHaveText([
    'No recibe pedidos',
    'No aparece en el buscador ni en su enlace',
    'No se pueden cambiar sus datos',
  ]);
  await expect(ownerNotice.getByRole('link', { name: 'Escribir a Hornilla' })).toHaveAttribute(
    'href',
    '/contacto',
  );
  const deskNotice = notice(dispatcher.page);
  await expect(deskNotice.getByText(/^La prueba gratis termina el .+\.$/)).toBeVisible();
  await expect(deskNotice).toContainText('Cuando termine, tu distribuidora queda en solo lectura:');
  await expect(
    deskNotice.getByText('Para seguir operando, habla con la persona titular de tu distribuidora.'),
  ).toBeVisible();
  await expect(deskNotice.getByRole('link')).toHaveCount(0);

  await setPlanAsAdmin(shop.id, { status: 'trial', trialEndsAt: inDays(-1) });
  await owner.page.reload();
  await dispatcher.page.reload();

  await expect(
    notice(owner.page).getByText(
      'Tu prueba gratis terminó y tu distribuidora está en solo lectura.',
      { exact: true },
    ),
  ).toBeVisible();
  await expect(owner.page.getByText('Prueba terminada', { exact: true })).toBeVisible();
  await expect(
    notice(dispatcher.page).getByText(
      'La prueba gratis terminó y tu distribuidora está en solo lectura.',
      { exact: true },
    ),
  ).toBeVisible();
  for (const page of [owner.page, dispatcher.page]) {
    await expect(page.getByRole('main')).not.toContainText('S/');
  }
  expect([...owner.errors, ...dispatcher.errors]).toEqual([]);
  // Out of "Pruebas por vencer" again, where other tests look for their own rows.
  await setPlanAsAdmin(shop.id, { status: 'active', trialEndsAt: inDays(-1) });
});
