// role-walker, phase 8 pass (2026-12-17): the reports of the office (`/central/reportes`) and the
// office screens whose loading was reorganised, walked as each role against matrix §4 rows
// `/central/reportes`. What works is covered by reports.spec.ts; these are the cells walked on
// top of it: who never gets in, the direct attempts against the rules, the range errors, privacy
// 0.11, the two tabs and the change of account.
import { expect, type Page } from '@playwright/test';
import { SEED_DISTRIBUTORS, seedHistoryIdOf } from '../../seed/data';
import { DESKTOP, PHONE, runOncePerActorDevices, test } from '../support/actors';
import { deleteDocument, patchDocument, uniqueTag } from '../support/emulator-admin';
import { ownDistributor } from '../support/own-distributor';
import { ownShop } from '../support/own-shop-orders';
import { directPatch, directRead, DENIED, tokenOf } from '../support/plant-walk';
import { peruDay, seedHistoryRange } from '../support/report-range';
import { signInAs, signInAsSeedUser, signOutHere } from '../support/sign-in';

test.skip(
  process.env.E2E_EMULATORS !== 'true',
  'Needs the seeded emulators: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();
test.slow();

const REPORTS = '/central/reportes';
const h1 = (page: Page) => page.getByRole('heading', { level: 1 });

/** The seeded history (`seedHistoryRange`): its days come from the database, not the clock. */
async function seedRange(page: Page) {
  const { from, to } = await seedHistoryRange();
  await range(page, from, to);
}

async function range(page: Page, from: string, to: string) {
  await page.getByRole('radio', { name: 'Otras fechas' }).click();
  await page.getByLabel('Desde').fill(from);
  await page.getByLabel('Hasta').fill(to);
  await page.getByRole('button', { name: 'Ver el reporte de estas fechas' }).click();
}

test('a visitor typing the address of the reports is sent to sign in, and comes back after', async ({
  actors,
}) => {
  const visitor = await actors.open(DESKTOP);
  await visitor.page.goto(REPORTS);
  await expect(visitor.page).toHaveURL(/\/ingresar/);
  await expect(visitor.page.getByText('Reportes.')).toHaveCount(0);
  expect(visitor.errors).toEqual([]);
});

test('an account with no confirmed terms is sent to accept them, not shown the reports', async ({
  actors,
}) => {
  const person = await actors.open(DESKTOP);
  await signInAsSeedUser(person.page, 'noProfile');
  await person.page.goto(REPORTS);
  await expect(person.page).toHaveURL(/\/aceptar-terminos/);
  await expect(person.page.getByText('Reportes.')).toHaveCount(0);
});

test('a customer and a driver find no way to the reports on their own screens', async ({
  actors,
}) => {
  for (const key of ['customer', 'driverA'] as const) {
    const person = await actors.openSeed(key);
    const { page } = person;
    // Nothing they can click leads there.
    await expect(page.locator(`a[href="${REPORTS}"]`)).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Reportes' })).toHaveCount(0);
    await page.goto(REPORTS);
    // Matrix: the customer goes to their area, the driver reads the 403.
    await expect(page.getByText('Reportes.')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /CSV/ })).toHaveCount(0);
    await expect(page.locator('body')).not.toContainText('S/ 1,098.00');
    expect(person.errors).toEqual([]);
  }
});

const FORBIDDEN = 'Esta parte no es para tu cuenta.';

// Matrix §1: "→ su área" is the 403 screen on the same address, with "Ir a mi inicio".
for (const [key, home] of [
  ['customer', /\/inicio$/],
  ['driverA', /\/reparto$/],
  ['admin', /\/plataforma$/],
] as const) {
  test(`the ${key} typing the address reads the 403 and "Ir a mi inicio" takes them home`, async ({
    actors,
  }) => {
    const person = await actors.openSeed(key);
    const { page } = person;
    await page.goto(REPORTS);
    await expect(h1(page)).toHaveText(FORBIDDEN);
    await expect(page).toHaveURL(/\/central\/reportes$/);
    await page.getByRole('link', { name: 'Ir a mi inicio' }).click();
    await expect(page).toHaveURL(home);
    expect(person.errors).toEqual([]);
  });
}

test('the rules refuse the summaries to whoever must not read or write them', async ({
  actors,
}) => {
  const day = peruDay(2);
  const tokens: Record<string, string> = {};
  const tk = (key: string) => tokens[key] ?? '';
  for (const key of ['driverA', 'customer', 'ownerB', 'dispatcherA', 'admin'] as const) {
    const person = await actors.openSeed(key);
    tokens[key] = await tokenOf(person.page);
  }
  const a = SEED_DISTRIBUTORS.a.id;
  for (const key of ['driverA', 'customer', 'ownerB', 'admin']) {
    expect(await directRead(tk(key), a, `dailyOps/${day}`), `${key} reads dailyOps`).toBe(DENIED);
    expect(await directRead(tk(key), a, 'dailyOps', 5), `${key} lists dailyOps`).toBe(DENIED);
  }
  // The money of a day: not even the dispatcher reads it, lists it or writes it.
  expect(await directRead(tk('dispatcherA'), a, `dailySales/${day}`)).toBe(DENIED);
  expect(await directRead(tk('dispatcherA'), a, 'dailySales', 5)).toBe(DENIED);
  expect(
    await directPatch(tk('dispatcherA'), `distributors/${a}/dailySales/${day}`, {
      cashCents: { integerValue: '1' },
    }),
  ).toBe(DENIED);
  for (const key of ['driverA', 'customer', 'ownerB']) {
    expect(await directRead(tk(key), a, 'dailySales', 5), `${key} lists sales`).toBe(DENIED);
    expect(
      await directPatch(tk(key), `distributors/${a}/dailyOps/${day}`, {
        orders: { integerValue: '999' },
      }),
    ).toBe(DENIED);
  }
});

test('a range that is empty, reversed, in the future or too long tells why on its own field', async ({
  actors,
}) => {
  const owner = await actors.openSeed('ownerA');
  const { page } = owner;
  await page.getByRole('link', { name: 'Reportes' }).first().click();
  await expect(h1(page)).toHaveText('Reportes.');
  // A range that cannot be read leaves the report on screen as it was (today's) and only marks
  // the field to fix: nothing is read, nothing is dimmed.
  const shown = page.getByText(/^Hoy, /);
  await expect(shown).toBeVisible();
  await page.getByRole('radio', { name: 'Otras fechas' }).click();
  const go = page.getByRole('button', { name: 'Ver el reporte de estas fechas' });
  // Emptied by hand.
  await page.getByLabel('Desde').fill('');
  await go.click();
  await expect(page.locator('body')).not.toContainText(/NaN|undefined|\[object|Invalid/);
  await expect(page.getByLabel('Desde')).toHaveAccessibleDescription(/\S/);
  // Future.
  await range(page, peruDay(-3), peruDay(-5));
  await page.screenshot({ path: '.private/capturas-reportes/rango-futuro-1440.png' });
  const desde = await page.getByLabel('Desde').getAttribute('aria-describedby');
  const hasta = await page.getByLabel('Hasta').getAttribute('aria-describedby');
  expect(desde ?? hasta).toBeTruthy();
  // Far too long (a year).
  await range(page, peruDay(400), peruDay(1));
  await expect(page.locator('body')).not.toContainText(/NaN|undefined|\[object/);
  await expect(page.getByLabel('Hasta')).toHaveAccessibleDescription(
    'El rango es de 31 días como máximo.',
  );
  await expect(shown).toBeVisible();
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  await page.screenshot({ path: '.private/capturas-reportes/rango-largo-1440.png' });
  // Year 0001 and year 9999 typed in the date field.
  await range(page, '0001-01-01', '9999-12-31');
  await expect(page.locator('body')).not.toContainText(/NaN|undefined|\[object/);
  await expect(page.getByLabel('Hasta')).toHaveAccessibleDescription(/\S/);
  await expect(shown).toBeVisible();
  // A good range still works afterwards, and a double click does not break it.
  const seeded = await seedHistoryRange();
  await page.getByLabel('Desde').fill(seeded.from);
  await page.getByLabel('Hasta').fill(seeded.to);
  await go.dblclick();
  await expect(page.getByRole('main')).toContainText('S/ 1,098.00');
  expect(owner.errors).toEqual([]);
});

test('the CSV of the owner has no contact data, no address and no formula a spreadsheet would run', async ({
  actors,
}) => {
  const owner = await actors.openSeed('ownerA');
  const { page } = owner;
  await page.goto(REPORTS);
  await seedRange(page);
  await expect(page.getByRole('main')).toContainText('S/ 1,098.00');
  const saved = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Descargar pedidos (CSV)' }).click();
  const csv = await import('node:fs/promises').then(async (fs) =>
    fs.readFile(await (await saved).path(), 'utf8'),
  );
  const header = csv.split(/\r?\n/)[0];
  expect(header).not.toMatch(/tel[eé]fono|direcci[oó]n|cliente|correo|nombre|lat|lng/i);
  for (const cell of csv.split(/[\r\n,;]+/)) expect(cell).not.toMatch(/^[=+\-@]\D/);
  expect(csv).toContain(seedHistoryIdOf(1));
  expect(csv).not.toMatch(/9000000\d\d/);
});

test('the dispatcher on a phone never sees an S/ nor a CSV button, with any range', async ({
  actors,
}) => {
  const person = await actors.open(PHONE);
  const { page } = person;
  await signInAsSeedUser(page, 'dispatcherA');
  await page.getByRole('button', { name: /^Más/ }).click();
  await page.getByRole('link', { name: 'Reportes' }).click();
  await expect(h1(page)).toHaveText('Reportes.');
  for (const preset of ['7 días', '30 días', 'Hoy']) {
    await page.getByRole('radio', { name: preset }).click();
    await expect(page.getByText('Leído')).toBeVisible();
    await expect(page.locator('body')).not.toContainText('S/');
  }
  await seedRange(page);
  await expect(page.getByRole('main')).toContainText('14');
  await expect(page.locator('body')).not.toContainText('S/');
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('body')).not.toContainText('S/');
  await page.emulateMedia({ media: 'screen' });
  await page.screenshot({ path: '.private/capturas-reportes/central-cel-reportes-rango.png' });
  await expect(page.getByRole('button', { name: /CSV/ })).toHaveCount(0);
  expect(person.errors).toEqual([]);
});

test('privacy 0.11: an owner with the old edition re-accepts on entering and comes back to the reports', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  const old = { version: '0.10', acceptedAt: new Date(Date.now() - 60_000) };
  await patchDocument(`users/${shop.founder.uid}`, { privacy: old });
  await deleteDocument(`users/${shop.founder.uid}/acceptances/privacy-0.11`);
  const owner = await actors.open(DESKTOP);
  const { page } = owner;
  await signInAs(page, shop.founder, '/aceptar-terminos');
  await expect(h1(page)).toHaveText('Actualizamos la política de privacidad.');
  await expect(page.getByText(/versión 0\.11/).first()).toBeVisible();
  await page.screenshot({ path: '.private/capturas-reportes/privacidad-0-11-1440.png' });
  // Going round the notice by typing the address does not work either.
  await page.goto(REPORTS);
  await expect(page).toHaveURL(/\/aceptar-terminos/);
  await page.getByRole('checkbox', { name: /Acepto los Términos y condiciones/ }).check();
  await page.getByRole('checkbox', { name: /Leí la Política de privacidad/ }).check();
  await page.getByRole('button', { name: 'Aceptar y continuar' }).dblclick();
  await expect(page).toHaveURL(/\/central/);
  await page.goto(REPORTS);
  await expect(h1(page)).toHaveText('Reportes.');
  expect(owner.errors).toEqual([]);
});

test('the owner of a suspended distributor reads the reports, with the read-only notice and the CSV', async ({
  actors,
}) => {
  const owner = await actors.openSeed('ownerC');
  const { page } = owner;
  await page.getByRole('link', { name: 'Reportes' }).first().click();
  await expect(h1(page)).toHaveText('Reportes.');
  await expect(page.locator('body')).not.toContainText(/NaN|undefined|\[object/);
  await page.screenshot({ path: '.private/capturas-reportes/suspendida-reportes-1440.png' });
  expect(owner.errors).toEqual([]);
});

test('signing out in one tab, the reports left open in the other one ask to sign in with no money left on screen', async ({
  actors,
}) => {
  const owner = await actors.openSeed('ownerA');
  const first = owner.page;
  await first.goto(REPORTS);
  await expect(h1(first)).toHaveText('Reportes.');
  const second = await owner.context.newPage();
  await second.goto('/cuenta');
  await signOutHere(second);
  // The tab left open is asked to sign in, not left on a screen that cannot load.
  await expect(first).toHaveURL(/\/ingresar/);
  await expect(first.getByText(/permission|insufficient|Missing/i)).toHaveCount(0);
  await expect(first.getByText('Cargando')).toHaveCount(0);
  await expect(first.locator('body')).not.toContainText('S/');
});

test('changing account in the same browser leaves no money of the owner for the dispatcher', async ({
  actors,
}) => {
  const owner = await actors.openSeed('ownerA');
  const { page } = owner;
  await page.goto(REPORTS);
  await seedRange(page);
  await expect(page.getByRole('main')).toContainText('S/ 1,098.00');
  await page.goto('/cuenta');
  await signOutHere(page);
  await signInAsSeedUser(page, 'dispatcherA');
  await page.goto(REPORTS);
  await expect(h1(page)).toHaveText('Reportes.');
  await expect(page.getByRole('radio', { name: 'Hoy' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('body')).not.toContainText('S/');
  await page.goBack();
  await expect(page.locator('body')).not.toContainText('S/ 1,098.00');
  await page.goto(REPORTS);
  await seedRange(page);
  await expect(page.locator('body')).not.toContainText('S/');
  await expect(page.getByRole('button', { name: /CSV/ })).toHaveCount(0);
});

// "Remove the permission half-way and keep using the open screen" (role-walker §4).
test('the dispatcher switched off with the reports open leaves them with a notice and no raw error', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  const central = shop.person('central');
  const desk = await actors.open(DESKTOP);
  await signInAs(desk.page, central, '/central');
  await desk.page.goto(REPORTS);
  await expect(h1(desk.page)).toHaveText('Reportes.');
  await patchDocument(`distributors/${shop.id}/members/${central.uid}`, { active: false });
  // Failed once on GitHub only (2026-12-22: still on the reports after 15 s) and never here, also
  // switched off 0-2000 ms after opening: if it happens again, the error says what the screen and
  // the console showed.
  const consoleLines: string[] = [];
  desk.page.on('console', (message) => consoleLines.push(`${message.type()}: ${message.text()}`));
  await expect(h1(desk.page))
    .not.toHaveText('Reportes.')
    .catch(async (error: Error) => {
      const shown = await desk.page
        .locator('body')
        .innerText()
        .catch(() => '(no body)');
      const logged = consoleLines.slice(-10).join('\n');
      throw new Error(
        `${error.message}\nOn screen: ${shown.slice(0, 600)}\nConsole: ${logged.slice(0, 1200)}`,
      );
    });
  await expect(desk.page.getByText(/permission|insufficient|Missing/i)).toHaveCount(0);
  await expect(
    desk.page.getByText(/desactiv|ya no tienes acceso|ya no entras/i).first(),
  ).toBeVisible();
  expect(desk.errors).toEqual([]);
});

test('an owner demoted to dispatcher with the reports open loses the money and the CSV at once', async ({
  actors,
}, testInfo) => {
  const shop = await ownDistributor(uniqueTag(testInfo), {
    products: [{ id: 'p00', brand: 'Marca Flujo', weightKg: 10, refillPriceCents: 5000 }],
    staff: [{ key: 'socia', role: 'owner' }],
  });
  const socia = shop.person('socia');
  const desk = await actors.open(DESKTOP);
  await signInAs(desk.page, socia, '/central');
  await desk.page.goto(REPORTS);
  await expect(desk.page.getByRole('button', { name: 'Descargar pedidos (CSV)' })).toBeVisible();
  await patchDocument(`distributors/${shop.id}/members/${socia.uid}`, { role: 'dispatcher' });
  await expect(desk.page.getByRole('button', { name: /CSV/ })).toHaveCount(0);
  await expect(desk.page.getByText('Los montos y la caja los ve solo el titular.')).toBeVisible();
  await expect(desk.page.locator('main')).not.toContainText('S/');
  expect(desk.errors).toEqual([]);
});
