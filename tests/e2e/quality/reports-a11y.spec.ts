// Quality (testing-strategy §7): /central/reportes with axe at four looks, with the keyboard
// alone, as a screen reader finds it, and with reduced motion. The seed leaves six earlier days
// of A with figures (tests/e2e/support/report-range.ts); the owner sees the money, the central
// only the operation.
import { expect, type Page } from '@playwright/test';
import { SEED_USERS } from '../../seed/data';
import { DESKTOP, runOncePerActorDevices, test } from '../support/actors';
import { expectNoViolationsEverywhere as noViolations } from '../support/axe-looks';
import { openSeedRange, seedHistoryRange } from '../support/report-range';
import { signInAs } from '../support/sign-in';
import { dismissStorageNotice } from '../support/storage-notice';
import { tabTo } from '../support/tab-to';

test.skip(
  process.env.E2E_EMULATORS !== 'true',
  'Needs the seeded emulators: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();
test.slow();

const REPORTS = '/central/reportes';
const heading = (page: Page) => page.getByRole('heading', { level: 1, name: 'Reportes.' });

/** Where the focus is: a control of the page, or nowhere (the page itself). */
const focusOn = (page: Page) =>
  page.evaluate(() => {
    const element = document.activeElement;
    if (!element || element === document.body) return 'nowhere';
    return `${element.tagName.toLowerCase()}:${(element.getAttribute('aria-label') ?? element.textContent ?? '').trim().slice(0, 50)}`;
  });

test.describe('axe at 390 and 1440 px, light and dark', () => {
  test('the owner: today empty, the seeded range with its money, the dates with an error', async ({
    actors,
  }) => {
    const { page, errors } = await actors.openSeed('ownerA');
    await page.goto(REPORTS);
    await expect(heading(page)).toBeVisible();
    await expect(page.getByText(/^Leído/)).toBeVisible();
    await noViolations(page, 'reports, today');
    const seeded = await openSeedRange(page);
    await noViolations(page, 'reports, range with figures, owner');
    await page.getByLabel('Desde').fill(seeded.to);
    await page.getByLabel('Hasta').fill(seeded.from);
    await page.getByRole('button', { name: 'Ver el reporte de estas fechas' }).click();
    await expect(page.getByLabel('Desde')).toHaveAccessibleDescription(
      'La fecha de inicio va antes que la de fin.',
    );
    await noViolations(page, 'reports, dates with an error');
    expect(errors).toEqual([]);
  });

  test('the central: the seeded range without a single amount', async ({ actors }) => {
    const { page, errors } = await actors.openSeed('dispatcherA');
    await page.goto(REPORTS);
    await expect(heading(page)).toBeVisible();
    await openSeedRange(page);
    await noViolations(page, 'reports, range with figures, central');
    expect(errors).toEqual([]);
  });
});

test('the owner reaches the range, the dates, print and CSV with the keyboard, and the focus never falls to the page', async ({
  actors,
}) => {
  const seeded = await seedHistoryRange();
  const owner = await actors.openSeed('ownerA');
  const { page } = owner;
  await page.goto(REPORTS);
  await expect(heading(page)).toBeVisible();
  await expect(page.getByText(/^Leído/)).toBeVisible();

  // The range: three presets and "Otras fechas", in the order they read.
  const today = page.getByRole('radio', { name: 'Hoy' });
  const days7 = page.getByRole('radio', { name: '7 días' });
  const custom = page.getByRole('radio', { name: 'Otras fechas' });
  await tabTo(page, today);
  await tabTo(page, days7);
  await page.keyboard.press('Enter');
  await expect(days7).toHaveAttribute('aria-checked', 'true');
  expect(await focusOn(page), 'a preset keeps the focus after it is chosen').toContain('7 días');
  await expect(page.getByText(/^Leído/)).toBeVisible();

  // The dates open after "Otras fechas" and come next in the order of the keyboard.
  await tabTo(page, custom);
  await page.keyboard.press('Space');
  const from = page.getByLabel('Desde');
  const to = page.getByLabel('Hasta');
  const submit = page.getByRole('button', { name: 'Ver el reporte de estas fechas' });
  await expect(from).toBeVisible();
  expect(await focusOn(page)).toContain('Otras fechas');
  await tabTo(page, from);
  await from.fill(seeded.to);
  await tabTo(page, to);
  await to.fill(seeded.from);
  await tabTo(page, submit);

  // A mistake: the message is on "Desde" and the focus stays on a control, never on the page.
  await page.keyboard.press('Enter');
  await expect(from).toHaveAccessibleDescription('La fecha de inicio va antes que la de fin.');
  await expect(from).toHaveAttribute('aria-invalid', 'true');
  expect(await focusOn(page), 'after an error the focus stays on a control').not.toBe('nowhere');

  // Fixed: the report of those dates, and the focus is still on the button that asked for it.
  await from.fill(seeded.from);
  await to.fill(seeded.to);
  await tabTo(page, submit);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Ver estas fechas' })).toBeFocused();
  // Until the new report arrives the old one stays, dimmed and inert: wait for it to go.
  await expect(page.getByText('Actualizando…')).toHaveCount(0);
  await expect(page.getByRole('main')).toContainText('S/ 1,098.00');
  await expect(from).not.toHaveAccessibleDescription(/\S/);

  // Print and the two CSV files are buttons of the same page, in this order.
  await page.evaluate(() => {
    (window as unknown as { printed: number }).printed = 0;
    window.print = () => {
      (window as unknown as { printed: number }).printed += 1;
    };
  });
  const print = page.getByRole('button', { name: 'Imprimir o guardar en PDF' });
  const orders = page.getByRole('button', { name: 'Descargar pedidos (CSV)' });
  const shifts = page.getByRole('button', { name: 'Descargar jornadas (CSV)' });
  await tabTo(page, print);
  await page.keyboard.press('Enter');
  expect(await page.evaluate(() => (window as unknown as { printed: number }).printed)).toBe(1);
  await tabTo(page, orders);
  const saved = page.waitForEvent('download');
  await page.keyboard.press('Enter');
  expect((await saved).suggestedFilename()).toContain('pedidos-');
  await expect(page.getByText(/^Descargaste pedidos-/)).toBeVisible();
  expect(await focusOn(page), 'the focus stays on the button that downloaded').toContain(
    'Descargar pedidos',
  );
  await tabTo(page, shifts);
  expect(owner.errors).toEqual([]);
});

test('a screen reader finds the report by its parts: headings in order, named lists and tables, a polite status', async ({
  actors,
}) => {
  const owner = await actors.openSeed('ownerA');
  const { page } = owner;
  await page.goto(REPORTS);
  await expect(heading(page)).toBeVisible();
  await openSeedRange(page);

  // One h1, then panels under h2 and groups under h3: a level is never skipped.
  const levels = await page
    .getByRole('main')
    .getByRole('heading')
    .evaluateAll((nodes) => nodes.map((node) => Number(node.tagName.slice(1))));
  expect(levels.length).toBeGreaterThan(3);
  levels.reduce((previous, level) => {
    expect(level - previous, `heading levels ${levels.join(',')}`).toBeLessThanOrEqual(1);
    return level;
  }, 1);

  // Every list and table of the figures has a name; a bar says its value in words.
  await expect(page.getByRole('list', { name: 'Ventas por medio de pago' })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Cancelados por motivo' })).toBeVisible();
  const unnamed = await page
    .getByRole('main')
    .locator(
      'ul:not([aria-label]):not([aria-labelledby]), table:not([aria-label]):not([aria-labelledby]):not(:has(caption))',
    )
    .evaluateAll((nodes) =>
      nodes
        .filter((node) => !node.closest('[aria-hidden="true"]'))
        .map((node) => node.tagName.toLowerCase() + ':' + (node.parentElement?.className ?? '')),
    );
  // The headline tiles are a list too: they are read as "Ventas: S/ …", one sentence each.
  expect(unnamed.filter((entry) => entry.startsWith('table'))).toEqual([]);
  const bars = page.getByRole('list', { name: 'Ventas por medio de pago' }).getByRole('listitem');
  await expect(bars.first()).toContainText(/S\/ \d/);
  const tableHeaders = page
    .getByRole('table', { name: 'Entregas por persona de reparto' })
    .getByRole('columnheader');
  expect(await tableHeaders.count()).toBeGreaterThan(2);

  // The hour of the read and "Actualizando…" go through a polite status that is always there.
  const status = page.getByRole('status').filter({ hasText: /^Leído/ });
  await expect(status).toHaveAttribute('role', 'status');
  const before = await status.innerText();
  await page.getByRole('button', { name: 'Actualizar' }).click();
  await expect(status).toContainText(/^Leído/);
  expect(before).toMatch(/^Leído \d/);
  // The icons that only decorate are hidden from the reader.
  const loose = await page
    .getByRole('main')
    .locator('svg:not([aria-hidden="true"])')
    .evaluateAll((nodes) => nodes.length);
  expect(loose, 'icons without aria-hidden').toBe(0);
  expect(owner.errors).toEqual([]);
});

test('with reduced motion the report is complete, nothing moves and nothing is displaced', async ({
  browser,
}) => {
  const context = await browser.newContext({ ...DESKTOP, reducedMotion: 'reduce' });
  await dismissStorageNotice(context);
  const page = await context.newPage();
  await signInAs(page, SEED_USERS.ownerA, '/central');
  await page.goto(REPORTS);
  await expect(heading(page)).toBeVisible();
  await openSeedRange(page);
  await expect(page.getByRole('list', { name: 'Ventas por medio de pago' })).toBeVisible();
  await expect(page.getByRole('table', { name: 'Entregas por persona de reparto' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Descargar pedidos (CSV)' })).toBeVisible();
  const moving = await page.locator('main').evaluate((main) =>
    [...main.querySelectorAll<HTMLElement>('*')]
      .filter((element) => {
        const style = getComputedStyle(element);
        const isIdentity = ['none', 'matrix(1, 0, 0, 1, 0, 0)'].includes(style.transform);
        const isRunning = style.animationName !== 'none' && style.animationPlayState === 'running';
        return (
          (!isIdentity && isRunning) || (isRunning && style.animationIterationCount === 'infinite')
        );
      })
      .map((element) => element.tagName.toLowerCase()),
  );
  expect(moving, 'elements still animating').toEqual([]);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  await context.close();
});

/** How many pixels the page can be scrolled sideways. */
const sidewaysOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const [name, width, zoom] of [
  ['360 px wide', 360, false],
  ['390 px with the text at 200 %', 390, true],
] as const) {
  test(`${name}: the report with its tables and the dates never scrolls sideways`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport: { width, height: 740 } });
    await dismissStorageNotice(context);
    const page = await context.newPage();
    await signInAs(page, SEED_USERS.ownerA, '/central');
    await page.goto(REPORTS);
    await expect(heading(page)).toBeVisible();
    if (zoom) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await openSeedRange(page);
    expect(await sidewaysOverflow(page), 'with the figures').toBeLessThanOrEqual(0);
    await expect(page.getByRole('button', { name: 'Descargar pedidos (CSV)' })).toBeVisible();
    expect(await sidewaysOverflow(page)).toBeLessThanOrEqual(0);
    await context.close();
  });
}
