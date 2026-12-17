import { readFile } from 'node:fs/promises';
import { expect, type Page } from '@playwright/test';
import { seedHistoryIdOf } from '../../seed/data';
import { DESKTOP, PHONE, runOncePerActorDevices, test } from '../support/actors';
import { type SeedRange, seedHistoryRange } from '../support/report-range';
import { signInAsSeedUser } from '../support/sign-in';

test.skip(
  process.env.E2E_EMULATORS !== 'true',
  'Needs the seeded emulators: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();
test.slow();

// PLAN 8.1–8.2, §11 2026-12-16 (invariant 14): the reports of the office. The seed left six
// earlier days of finished orders in A (`SEED_HISTORY_A`); the range of the days it wrote them
// in, read from the database (`seedHistoryRange`), holds exactly those, whatever the clock and
// other specs do. The owner sees the money and
// downloads the CSV; the dispatcher sees the operation without a single amount; a driver never
// gets in.

const REPORTS = '/central/reportes';
const FORBIDDEN = 'Esta parte no es para tu cuenta.';
/** Picks the days the seed wrote its history in (`seedHistoryRange`), and gives them back. */
async function openSeedHistory(page: Page): Promise<SeedRange> {
  const seeded = await seedHistoryRange();
  await page.getByRole('radio', { name: 'Otras fechas' }).click();
  await page.getByLabel('Desde').fill(seeded.from);
  await page.getByLabel('Hasta').fill(seeded.to);
  await page.getByRole('button', { name: 'Ver el reporte de estas fechas' }).click();
  return seeded;
}

/** A headline tile of the report, by its label. */
const figure = (page: Page, label: string) =>
  page
    .getByRole('main')
    .getByRole('listitem')
    .filter({ has: page.getByText(label, { exact: true }) })
    .first();

/** One row of a bar list ("Ventas por medio de pago"), by its label. */
const barRow = (page: Page, list: string, label: string) =>
  page.getByRole('list', { name: list }).getByRole('listitem').filter({ hasText: label });

test('the owner sees the money of the range and downloads its orders as CSV', async ({
  actors,
}) => {
  const owner = await actors.openSeed('ownerA');
  const { page } = owner;
  await page.getByRole('link', { name: 'Reportes' }).first().click();
  await expect(page).toHaveURL(new RegExp(`${REPORTS}$`));
  await expect(page.getByRole('heading', { level: 1, name: 'Reportes.' })).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Hoy' })).toHaveAttribute('aria-checked', 'true');

  const { from: FROM, to: TO } = await openSeedHistory(page);

  await expect(figure(page, 'Ventas')).toContainText('S/ 1,098.00');
  await expect(figure(page, 'Pedidos')).toContainText('14');
  await expect(figure(page, 'Balones entregados')).toContainText(
    '13 recargas · 2 balones completos',
  );
  await expect(figure(page, 'Tiempo de entrega')).toContainText('10 min');
  // The median comes from 5-minute bands (PLAN §11): only that it is said is checked here.
  await expect(figure(page, 'Tiempo de entrega')).toContainText(/la mitad tardó menos de \d+ min/);
  await expect(figure(page, 'Entregas a tiempo')).toContainText('60 %');
  const PAYMENTS = 'Ventas por medio de pago';
  await expect(barRow(page, PAYMENTS, 'Efectivo')).toContainText('S/ 544.00');
  await expect(barRow(page, PAYMENTS, 'Yape')).toContainText('S/ 341.00');
  await expect(barRow(page, PAYMENTS, 'Plin')).toContainText('S/ 213.00');
  await expect(page.getByText('Descuentos de promociones')).toBeVisible();
  await expect(page.getByRole('main')).toContainText('S/ 10.00');
  const driver = page.getByRole('row', { name: /C\. Repartidor/ });
  await expect(driver).toContainText('S/ 490.00');
  await expect(driver).toContainText('S/ 400.00');

  const saved = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Descargar pedidos (CSV)' }).click();
  const download = await saved;
  expect(download.suggestedFilename()).toBe(`pedidos-${FROM}-a-${TO}.csv`);
  const csv = await readFile(await download.path(), 'utf8');
  const lines = csv.trim().split(/\r?\n/);
  expect(lines).toHaveLength(15);
  expect(lines[0]).toContain('Total (S/)');
  expect(csv).toContain(seedHistoryIdOf(1));
  expect(csv).toContain('Sin balón vacío');
  // The customer's contact never leaves Hornilla.
  expect(csv).not.toContain('Vecino');
  expect(csv).not.toContain('Calle Pasada');
  await expect(page.getByText(`Descargaste pedidos-${FROM}-a-${TO}.csv (14 filas).`)).toBeVisible();

  const shifts = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Descargar jornadas (CSV)' }).click();
  expect((await shifts).suggestedFilename()).toBe(`jornadas-${FROM}-a-${TO}.csv`);
  expect(owner.errors).toEqual([]);
});

test('the dispatcher sees the operation of the range on a phone without a single amount', async ({
  actors,
}) => {
  const { from: FROM, to: TO } = await seedHistoryRange();
  const dispatcher = await actors.open(PHONE);
  const { page } = dispatcher;
  await signInAsSeedUser(page, 'dispatcherA');
  await page.goto(REPORTS);
  await expect(page.getByRole('heading', { level: 1, name: 'Reportes.' })).toBeVisible();
  await expect(page.getByText('Los montos y la caja los ve solo el titular.')).toBeVisible();
  // A reversed range is told on "Desde", the field to fix.
  await page.getByRole('radio', { name: 'Otras fechas' }).click();
  await page.getByLabel('Desde').fill(TO);
  await page.getByLabel('Hasta').fill(FROM);
  await page.getByRole('button', { name: 'Ver el reporte de estas fechas' }).click();
  await expect(page.getByLabel('Desde')).toHaveAccessibleDescription(
    'La fecha de inicio va antes que la de fin.',
  );

  await openSeedHistory(page);

  await expect(figure(page, 'Pedidos')).toContainText('14');
  await expect(figure(page, 'Entregas a tiempo')).toContainText('60 %');
  const drivers = page.getByRole('list', { name: 'Entregas por persona de reparto' });
  await expect(drivers).toContainText('C. Repartidor');
  await expect(drivers).toContainText('O. Repartidora');
  await expect(barRow(page, 'Cancelados por motivo', 'Sin balón vacío')).toContainText('1');
  const main = page.getByRole('main');
  await expect(main).not.toContainText('S/');
  await expect(main).not.toContainText('Ventas');
  await expect(page.getByRole('button', { name: /CSV/ })).toHaveCount(0);
  expect(dispatcher.errors).toEqual([]);
});

// PLAN §11 2026-12-16 (user): the report prints, or saves as PDF, with the browser's own print.
// On paper only the sheet stays: its head says whose, which days, when and by whom; light
// tokens even from the dark theme; the dispatcher's paper has no amount either.
for (const key of ['ownerA', 'dispatcherA'] as const) {
  test(`the ${key} prints the report in light ink, without the frame or its buttons`, async ({
    actors,
  }) => {
    const actor = await actors.open(Object.assign({}, DESKTOP, { colorScheme: 'dark' as const }));
    const { page } = actor;
    await signInAsSeedUser(page, key);
    await page.goto(REPORTS);
    await openSeedHistory(page);
    await expect(figure(page, 'Pedidos')).toContainText('14');
    const print = page.getByRole('button', { name: 'Imprimir o guardar en PDF' });
    await expect(print).toBeVisible();

    await page.emulateMedia({ media: 'print' });

    await expect(print).toBeHidden();
    await expect(page.getByRole('radio', { name: 'Hoy' })).toBeHidden();
    await expect(page.getByRole('button', { name: 'Actualizar' })).toBeHidden();
    await expect(page.getByRole('navigation', { name: 'Principal' })).toBeHidden();
    const head = page.locator('[data-print-sheet] > header');
    await expect(head).toBeVisible();
    await expect(head).toContainText('Gas Demo Norte');
    await expect(head).toContainText(key === 'ownerA' ? 'Titular' : 'Central');
    await expect(
      page.getByRole('table', { name: 'Entregas por persona de reparto' }),
    ).toBeVisible();
    const paper = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(paper).toBe('rgb(255, 255, 255)');
    const main = page.getByRole('main');
    if (key === 'dispatcherA') await expect(main).not.toContainText('S/');
    else await expect(main).toContainText('S/ 1,098.00');
    const pdf = await page.pdf({ format: 'A4' });
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(actor.errors).toEqual([]);
  });
}

for (const key of ['driverA', 'customer'] as const) {
  test(`the ${key} never opens the reports by typing their address`, async ({ actors }) => {
    const { page, errors } = await actors.openSeed(key);
    await page.goto(REPORTS);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(FORBIDDEN);
    await expect(page.getByText('Reportes.')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}
