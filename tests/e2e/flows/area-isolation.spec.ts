import { expect, type Page } from '@playwright/test';
import { SEED_DISTRIBUTORS, SEED_USERS } from '../../seed/data';
import { DESKTOP, runOncePerActorDevices, test } from '../support/actors';
import { deviceStorageDump } from '../support/device-storage';
import { SEED_HOME_PATH, type SeedUserKey, signInHere } from '../support/sign-in';

test.skip(
  process.env.E2E_EMULATORS !== 'true',
  'Needs the seeded emulators: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();
// Every actor opens a context of its own, which loads the app cold (nothing cached): with
// all the workers doing the same, two actors do not fit in the budget of one screen.
test.slow();

const FORBIDDEN = 'Esta parte no es para tu cuenta.';
// Says for whom the zone is, in general words: nothing of any distributor shows (PLAN 4.7).
const AUDIENCE_OF = (path: string) =>
  path.startsWith('/reparto')
    ? 'Esta parte es para el reparto de la distribuidora.'
    : path.startsWith('/plataforma')
      ? 'Esta parte es para el equipo de Hornilla.'
      : 'Esta parte es para la central de la distribuidora.';

/** The 403 screen: it stays on the address, names the zone's audience and shows nothing of it. */
async function expectForbidden(page: Page, path: string, home: string) {
  await expect(page).toHaveURL(new RegExp(`${path}$`));
  await expect(heading(page)).toHaveText(FORBIDDEN);
  await expect(page.getByText(AUDIENCE_OF(path))).toBeVisible();
  await expect(page.getByText('Error 403')).toBeVisible();
  // Nothing of the zone: no navigation bar, no panel, no other heading.
  await expect(page.getByRole('navigation', { name: 'Principal' })).toHaveCount(0);
  await expect(page.getByRole('heading')).toHaveCount(1);
  await expect(page.getByRole('link', { name: 'Ir a mi inicio' })).toHaveAttribute('href', home);
}
const { a, b } = SEED_DISTRIBUTORS;
const { ownerB, dispatcherB, driverB } = SEED_USERS;

const heading = (page: Page) => page.getByRole('heading', { level: 1 });

// PLAN 2.4 and the criterion of phase 2: nobody opens an area that is not theirs by typing its
// address. Each account lands on its own area and is told why.
const FOREIGN_AREAS: [SeedUserKey, string][] = [
  ['ownerB', '/reparto'],
  ['ownerB', '/plataforma'],
  ['dispatcherA', '/reparto'],
  ['dispatcherA', '/plataforma'],
  ['driverA', '/central'],
  ['driverA', '/central/pedidos'],
  ['driverA', '/central/jornadas'],
  ['driverA', '/plataforma'],
  ['customer', '/central'],
  ['customer', '/central/pedidos'],
  ['customer', '/central/jornadas'],
  ['customer', '/reparto'],
  ['customer', '/plataforma'],
  ['admin', '/central'],
  ['admin', '/reparto'],
];

for (const [key, path] of FOREIGN_AREAS) {
  test(`${key} typing ${path} gets the 403 screen and a way to its own area`, async ({
    actors,
  }) => {
    const { page, errors } = await actors.openSeed(key);

    await page.goto(path);

    await expectForbidden(page, path, SEED_HOME_PATH[key]);
    await page.getByRole('link', { name: 'Ir a mi inicio' }).click();
    await expect(page).toHaveURL(new RegExp(`${SEED_HOME_PATH[key]}$`));
    expect(errors).toEqual([]);
  });
}

test('the platform admin opens the platform panel, and nobody else is offered it', async ({
  actors,
}) => {
  const admin = await actors.openSeed('admin');
  const owner = await actors.openSeed('ownerA');

  await admin.page.goto('/plataforma');
  await owner.page.goto('/cuenta');

  await expect(admin.page).toHaveURL(/\/plataforma$/);
  await expect(heading(admin.page)).toHaveText('Altas pendientes.');
  await expect(admin.page.getByText(FORBIDDEN)).toHaveCount(0);
  await expect(heading(owner.page)).toHaveText('Tu cuenta.');
  await expect(owner.page.getByRole('link', { name: 'Abrir Central' })).toBeVisible();
  await expect(owner.page.getByRole('link', { name: /Plataforma/ })).toHaveCount(0);
  expect([...admin.errors, ...owner.errors]).toEqual([]);
});

test('a visitor typing /central signs in first and is still kept out of it', async ({ actors }) => {
  const { page, errors } = await actors.open(DESKTOP);

  await page.goto('/central');

  await expect(page).toHaveURL(/\/ingresar\?desde=%2Fcentral$/);
  await expect(page.getByText('Ingresa para continuar.')).toBeVisible();
  await signInHere(page, SEED_USERS.customer);
  await expectForbidden(page, '/central', '/inicio');
  expect(errors).toEqual([]);
});

// Flow 5 of testing-strategy §3: the owner of A sees nothing of B on any screen or by URL.
test('the owners of A and B work at the same time and each sees only their own', async ({
  actors,
}) => {
  const ownerOfA = await actors.openSeed('ownerA');
  const ownerOfB = await actors.openSeed('ownerB');
  const tracesOfB = [b.id, b.name, b.slug, ownerB.displayName, dispatcherB.uid, driverB.uid];

  await expect(heading(ownerOfA.page)).toHaveText(`Hoy en ${a.name}.`);
  await expect(heading(ownerOfB.page)).toHaveText(`Hoy en ${b.name}.`);
  // Exact: the listing status above also shows the link, as a whole address (PLAN 2.11).
  await expect(ownerOfA.page.getByText(`/d/${a.slug}`, { exact: true })).toBeVisible();
  await expect(ownerOfB.page.getByText(`/d/${b.slug}`, { exact: true })).toBeVisible();
  await expect(ownerOfA.page.getByLabel('Cambiar de distribuidora')).toHaveCount(0);
  for (const path of ['/central', '/cuenta', '/pedidos', '/inicio']) {
    await ownerOfA.page.goto(path);
    await expect(heading(ownerOfA.page)).toBeVisible();
    await expect(ownerOfA.page.locator('[aria-busy="true"]')).toHaveCount(0);
    await expect(ownerOfA.page.getByText(b.name)).toHaveCount(0);
  }
  const stored = await deviceStorageDump(ownerOfA.page);
  for (const trace of tracesOfB)
    expect.soft(stored, `storage of A keeps ${trace}`).not.toContain(trace);

  // The owner of A points the remembered distributor at B by hand and reloads.
  await ownerOfA.page.evaluate(
    ([uid, distributorId]) =>
      localStorage.setItem(`hornilla.currentDistributor.${uid}`, distributorId),
    [ownerOfA.user.uid, b.id] as const,
  );
  await ownerOfA.page.goto('/central');

  await expect(heading(ownerOfA.page)).toHaveText(`Hoy en ${a.name}.`);
  await expect(ownerOfA.page.getByText(b.name)).toHaveCount(0);
  // Meanwhile nothing moved for the owner of B, who never reloaded.
  await expect(heading(ownerOfB.page)).toHaveText(`Hoy en ${b.name}.`);
  expect([...ownerOfA.errors, ...ownerOfB.errors]).toEqual([]);
});
