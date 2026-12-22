// Quality (testing-strategy §7, perf-a11y-auditor) of PLAN 4.8 and 4.9: what the book of customers
// and the phone order cost in reads, axe in the four looks, keyboard focus and reduced motion on
// the book, the finder and the point at the door. EVERYTHING HERE IS INVENTED.
import { expect, type Page } from '@playwright/test';
import { DESKTOP, PHONE, runOncePerActorDevices, test } from '../support/actors';
import { expectNoViolationsEverywhere } from '../support/axe-looks';
import { writeDocument } from '../support/emulator-admin';
import { countFirestoreReads, type FirestoreReads } from '../support/firestore-reads';
import { openHomeMap, PARK_LABEL, searchHomeAddress } from '../support/home-point';
import { reportMeasure } from '../support/measure';
import { stubMapServices } from '../support/order-fixtures';
import type { OwnDistributor } from '../support/own-distributor';
import { approveShiftOf, carrying, h1, ownShop, pendingCards } from '../support/own-shop-orders';
import { signInAs } from '../support/sign-in';

test.skip(
  process.env.E2E_EMULATORS !== 'true' || process.env.E2E_ORDERS === 'closed',
  'Needs the seeded emulators with ordering open: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();
test.slow();

const PHONE_NUMBER = '900000061';
const CARD_NAME = 'Z. Ficha Calidad';
const DOOR_BUTTON = 'Estoy en la puerta: guardar este punto';
const MAX_CARD_READS = 50;
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });

async function writeCard(shop: OwnDistributor, phone: string, name: string, ageDays = 0) {
  const at = new Date(Date.now() - 120_000 - ageDays * 86_400_000);
  const by = shop.founder.uid;
  await writeDocument(`distributors/${shop.id}/customers/${phone}`, {
    phone,
    name,
    addressLine: 'Av. Ficha 3',
    reference: null,
    point: { lat: shop.plant.latitude, lng: shop.plant.longitude },
    pointBy: by,
    pointAt: at,
    updatedBy: by,
    updatedAt: at,
    consentBy: by,
    consentAt: at,
    lastOrderAt: at,
  });
}

const cardReads = async (reads: FirestoreReads) =>
  (await reads.documentNames()).filter((name) => name.includes('/customers/')).length;

/** The card documents that arrive once nothing is left to answer. */
async function settledCardReads(page: Page, reads: FirestoreReads): Promise<number> {
  await page.waitForTimeout(800);
  await expect.poll(reads.unansweredQueries).toBe(0);
  return cardReads(reads);
}

/** What has the focus, as a person with a screen reader would be told. */
const focused = (page: Page) =>
  page.evaluate(() => {
    const element = document.activeElement;
    if (!element || element === document.body) return 'body';
    const text = element.getAttribute('aria-label') ?? element.textContent ?? '';
    return `${element.tagName.toLowerCase()} ${text.replace(/\s+/g, ' ').trim().slice(0, 60)}`;
  });

test('reads: the book brings at most 50 cards and the phone search reads only a whole number', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  await Promise.all(
    Array.from({ length: 60 }, (_, index) =>
      writeCard(shop, `9000003${String(index).padStart(2, '0')}`, `Z. Ficha ${index}`, 1),
    ),
  );
  await writeCard(shop, PHONE_NUMBER, CARD_NAME);
  const central = await actors.open(DESKTOP);
  const { page } = central;
  const reads = await countFirestoreReads(page);
  await stubMapServices(page);
  await signInAs(page, shop.person('central'), '/central');
  await page.goto('/central/pedidos');
  await expect(h1(page, 'Pedidos')).toBeVisible();
  expect(await settledCardReads(page, reads), 'the board reads no card').toBe(0);

  await button(page, 'Libreta').click();
  await expect(page.getByRole('list', { name: 'Fichas de la libreta' })).toBeVisible();
  const opened = await settledCardReads(page, reads);
  expect(opened).toBe(MAX_CARD_READS);

  await page.getByRole('searchbox').pressSequentially(PHONE_NUMBER.slice(0, 8), { delay: 60 });
  expect(await settledCardReads(page, reads), 'eight digits read nothing').toBe(opened);
  await page.getByRole('searchbox').press(PHONE_NUMBER.slice(8));
  await expect(button(page, `Editar la ficha de ${CARD_NAME}`)).toBeVisible();
  const searched = await settledCardReads(page, reads);
  expect(searched - opened).toBeLessThanOrEqual(1);

  await page.getByRole('searchbox').fill('');
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  const returned = await settledCardReads(page, reads);
  await page.goto('/central/pedidos');
  await button(page, 'Pedido por teléfono').first().click();
  await expect(page.getByLabel('Nombre de quien llama')).toBeFocused();
  const before = await settledCardReads(page, reads);
  await page.getByLabel('Celular').pressSequentially(PHONE_NUMBER.slice(0, 8), { delay: 60 });
  expect(await settledCardReads(page, reads)).toBe(before);
  await page.getByLabel('Celular').press(PHONE_NUMBER.slice(8));
  await expect(button(page, `Usar los datos de ${CARD_NAME}`)).toBeVisible();
  const inCall = await settledCardReads(page, reads);
  expect(inCall - before).toBeLessThanOrEqual(1);
  reportMeasure(
    testInfo,
    'reads',
    `book opened ${opened}; whole number +${searched - opened}; one return to the window +${
      returned - searched
    }; phone order, whole number +${inCall - before} (0 for each of the first 8 digits)`,
  );
});

test('the book: axe in four looks, and the focus on edit, close and delete', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  await writeCard(shop, PHONE_NUMBER, CARD_NAME);
  await writeCard(shop, '900000062', 'Z. Ficha Vencida', 500);
  const central = await actors.open(DESKTOP);
  const { page } = central;
  await stubMapServices(page);
  await signInAs(page, shop.person('central'), '/central');
  await page.goto('/central/pedidos');
  await button(page, 'Libreta').focus();
  await page.keyboard.press('Enter');
  const edit = button(page, `Editar la ficha de ${CARD_NAME}`);
  await expect(edit).toBeVisible();
  await expectNoViolationsEverywhere(page, 'the book');
  await page.setViewportSize(DESKTOP.viewport);

  await edit.focus();
  await page.keyboard.press('Enter');
  await expect.soft(page.getByRole('heading', { level: 2, name: CARD_NAME })).toBeFocused();
  await expectNoViolationsEverywhere(page, 'the editor of a card');
  await page.setViewportSize(DESKTOP.viewport);
  await button(page, 'Cancelar').focus();
  await page.keyboard.press('Enter');
  await expect.soft(edit, 'back to "Editar" after "Cancelar"').toBeFocused();

  const remove = button(page, `Borrar la ficha de ${CARD_NAME}`);
  await remove.focus();
  await page.keyboard.press('Enter');
  const question = page.getByRole('group').filter({ has: button(page, 'Borrar de la libreta') });
  await expect(question.first()).toBeVisible();
  reportMeasure(testInfo, 'focus', `delete asked: ${await focused(page)}`);
  await expectNoViolationsEverywhere(page, 'the delete question');
  await page.setViewportSize(DESKTOP.viewport);
  await page.keyboard.press('Escape');
  await expect.soft(button(page, 'Borrar de la libreta'), 'Esc closes').toHaveCount(0);
  reportMeasure(testInfo, 'focus', `delete cancelled with Esc: ${await focused(page)}`);

  await remove.focus();
  await page.keyboard.press('Enter');
  await button(page, 'Borrar de la libreta').focus();
  await page.keyboard.press('Enter');
  await expect(edit).toHaveCount(0);
  await page.waitForTimeout(600);
  reportMeasure(testInfo, 'focus', `card deleted: ${await focused(page)}`);

  await button(page, /^Pedido por teléfono/)
    .first()
    .click();
  await page.getByLabel('Nombre de quien llama').fill('Otra Persona');
  await page.getByLabel('Celular').fill('900000062');
  await expect(button(page, /^Usar los datos de/)).toBeVisible();
  await expectNoViolationsEverywhere(page, 'the phone order with the strip of the book');
  await page.setViewportSize(DESKTOP.viewport);
  await button(page, /^Usar los datos de/).focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(700);
  reportMeasure(testInfo, 'focus', `replace question: ${await focused(page)}`);
  await expectNoViolationsEverywhere(page, 'the replace question');
  await page.setViewportSize(DESKTOP.viewport);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  reportMeasure(testInfo, 'focus', `replace cancelled with Esc: ${await focused(page)}`);
});

// Finding of 2026-12-22 (perf-a11y-auditor): the question takes the place of the button that
// asked, and Esc leaves the focus on the page. Turns green once fixed.
test('the book: Esc on the delete question gives the focus back to "Borrar"', async ({
  actors,
}, testInfo) => {
  test.fail();
  const shop = await ownShop(testInfo);
  await writeCard(shop, PHONE_NUMBER, CARD_NAME);
  const central = await actors.open(DESKTOP);
  const { page } = central;
  await signInAs(page, shop.person('central'), '/central');
  await page.goto('/central/pedidos');
  await button(page, 'Libreta').click();
  const remove = button(page, `Borrar la ficha de ${CARD_NAME}`);
  await remove.focus();
  await page.keyboard.press('Enter');
  await expect(button(page, 'Borrar de la libreta')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(button(page, 'Borrar de la libreta')).toHaveCount(0);
  await expect(remove).toBeFocused({ timeout: 2_000 });
});

/** `getCurrentPosition` that answers only when the test says so. */
async function holdTheGps(page: Page) {
  await page.addInitScript(() => {
    const waiting: (() => void)[] = [];
    (
      window as unknown as { releaseGps: (lat: number, lng: number, m: number) => void }
    ).releaseGps = (latitude, longitude, accuracy) => {
      const answer = waiting.shift();
      (window as unknown as { gpsAnswer: unknown }).gpsAnswer = {
        coords: { latitude, longitude, accuracy },
        timestamp: Date.now(),
      };
      answer?.();
    };
    navigator.geolocation.getCurrentPosition = (success) => {
      waiting.push(() =>
        success((window as unknown as { gpsAnswer: GeolocationPosition }).gpsAnswer),
      );
    };
  });
}
const releaseGps = (page: Page, lat: number, lng: number, meters: number) =>
  page.evaluate(
    ([latitude, longitude, accuracy]) =>
      (window as unknown as { releaseGps: (a: number, b: number, c: number) => void }).releaseGps(
        latitude!,
        longitude!,
        accuracy!,
      ),
    [lat, lng, meters],
  );

test('the finder: axe and focus with results, the map and the search of the GPS', async ({
  actors,
}, testInfo) => {
  const visitor = await actors.open(PHONE);
  const { page } = visitor;
  await holdTheGps(page);
  await page.goto('/');
  await searchHomeAddress(page, 'Parque Uno, Lima');
  await expect(button(page, PARK_LABEL)).toBeVisible();
  reportMeasure(testInfo, 'focus', `results arrived: ${await focused(page)}`);
  await expectNoViolationsEverywhere(page, 'the address results');
  await page.setViewportSize(PHONE.viewport);
  await button(page, PARK_LABEL).focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(1_200);
  reportMeasure(testInfo, 'focus', `result chosen: ${await focused(page)}`);

  const change = button(page, 'Cambiar');
  await change.focus();
  await page.keyboard.press('Enter');
  await openHomeMap(page);
  await expectNoViolationsEverywhere(page, 'the map of the finder');
  await page.setViewportSize(PHONE.viewport);
  await button(page, 'Buscar desde este punto').focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(1_200);
  reportMeasure(testInfo, 'focus', `point of the map chosen: ${await focused(page)}`);

  await button(page, 'Cambiar').click();
  await button(page, 'Usar mi ubicación').focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(800);
  const announced = await page.evaluate(() =>
    [...document.querySelectorAll('[role=status],[role=alert],[aria-live]')]
      .map((node) => node.textContent ?? '')
      .filter((text) => /Buscando tu ubicación/.test(text)),
  );
  const shown = await page
    .getByText('Buscando tu ubicación…')
    .evaluateAll((nodes) =>
      nodes.map((node) => (node.closest('.sr-only') ? 'screen reader only' : 'visible')),
    );
  reportMeasure(
    testInfo,
    'locating',
    `home finder: text ${shown.join(',') || 'none'}; live regions that say it: ${announced.length}; focus: ${await focused(page)}`,
  );
  await expectNoViolationsEverywhere(page, 'the finder searching the GPS');
  expect(visitor.errors).toEqual([]);
});

test('the door: axe while searching, asking and counting down; where the focus goes', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  await approveShiftOf(shop, 'uno');
  await writeCard(shop, PHONE_NUMBER, CARD_NAME);
  const central = await actors.open(DESKTOP);
  await stubMapServices(central.page);
  await signInAs(central.page, shop.person('central'), '/central');
  await central.page.goto('/central/pedidos');
  await button(central.page, 'Pedido por teléfono').first().click();
  await central.page.getByLabel('Celular').fill(PHONE_NUMBER);
  await button(central.page, /^Usar los datos de/).click();
  await button(central.page, 'Agregar Balón 10 kg Marca Flujo, recarga').click();
  await central.page.getByLabel('Ya le avisé a la persona que sus datos se anotan.').check();
  await button(central.page, 'Registrar pedido').click();
  await expect(central.page.getByText(/^Registraste el pedido #/)).toBeVisible();

  const driver = await actors.open(PHONE);
  const { page } = driver;
  await holdTheGps(page);
  await signInAs(page, shop.person('uno'), '/reparto');
  await pendingCards(page)
    .first()
    .getByRole('button', { name: /^Aceptar/ })
    .click();
  await button(page, 'Voy en camino').click();
  await button(page, 'Llegué').click();
  await expect(carrying(page, 'Llegaste')).toBeVisible();
  const door = button(page, DOOR_BUTTON);
  await expect(door).toBeVisible();

  await door.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('[aria-busy="true"]')).toBeVisible();
  reportMeasure(testInfo, 'focus', `door searching: ${await focused(page)}`);
  await expectNoViolationsEverywhere(page, 'the door searching the GPS');
  await page.setViewportSize(PHONE.viewport);

  const lat = shop.plant.latitude + 0.002;
  await releaseGps(page, lat, shop.plant.longitude, 60);
  await expect(button(page, 'Guardar igual')).toBeVisible();
  await page.waitForTimeout(700);
  reportMeasure(testInfo, 'focus', `doubtful question: ${await focused(page)}`);
  await expectNoViolationsEverywhere(page, 'the doubtful question');
  await page.setViewportSize(PHONE.viewport);
  await page.keyboard.press('Escape');
  await expect(door).toBeVisible();
  reportMeasure(testInfo, 'focus', `doubtful question closed with Esc: ${await focused(page)}`);

  await door.focus();
  await page.keyboard.press('Enter');
  await releaseGps(page, lat, shop.plant.longitude, 60);
  await button(page, 'Guardar igual').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('timer')).toBeVisible();
  reportMeasure(testInfo, 'focus', `point saved: ${await focused(page)}`);
  await expectNoViolationsEverywhere(page, 'the door counting down');
  expect(driver.errors).toEqual([]);
});

test.describe('reduced motion', () => {
  test('choosing a point on the home never asks for a smooth scroll', async ({ actors }) => {
    const visitor = await actors.open(PHONE);
    const { page } = visitor;
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(() => {
      const asked: string[] = [];
      (window as unknown as { scrolls: string[] }).scrolls = asked;
      const original = Element.prototype.scrollIntoView;
      Element.prototype.scrollIntoView = function (options) {
        asked.push(typeof options === 'object' ? (options.behavior ?? 'auto') : 'auto');
        original.call(this, options);
      };
    });
    await page.goto('/');
    await openHomeMap(page);
    await page.getByRole('group', { name: /Mapa para marcar/ }).click();
    await expect(page.getByText(/^Marca puesta/)).toBeVisible();
    await button(page, 'Buscar desde este punto').click();
    await expect(page.getByText('Punto marcado en el mapa')).toBeVisible();
    const scrolls = () => page.evaluate(() => (window as unknown as { scrolls: string[] }).scrolls);
    await expect.poll(async () => (await scrolls()).length).toBeGreaterThanOrEqual(3);
    expect(await scrolls()).not.toContain('smooth');
    expect(visitor.errors).toEqual([]);
  });
});

test('text at 200 % on a phone: the finder with its map and the book never scroll sideways', async ({
  actors,
}, testInfo) => {
  const sideways = (page: Page) =>
    page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  const big = (page: Page) => page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  const visitor = await actors.open(PHONE);
  await visitor.page.goto('/');
  await big(visitor.page);
  await searchHomeAddress(visitor.page, 'Parque Uno, Lima');
  await expect(button(visitor.page, PARK_LABEL)).toBeVisible();
  await openHomeMap(visitor.page);
  expect(await sideways(visitor.page), 'finder').toBeLessThanOrEqual(0);

  const shop = await ownShop(testInfo);
  await writeCard(shop, PHONE_NUMBER, CARD_NAME);
  const office = await actors.open(PHONE);
  await stubMapServices(office.page);
  await signInAs(office.page, shop.person('central'), '/central');
  await office.page.goto('/central/pedidos');
  await big(office.page);
  await button(office.page, 'Libreta').click();
  await expect(button(office.page, `Editar la ficha de ${CARD_NAME}`)).toBeVisible();
  expect(await sideways(office.page), 'book list').toBeLessThanOrEqual(0);
  await button(office.page, `Editar la ficha de ${CARD_NAME}`).click();
  await expect(button(office.page, 'Guardar ficha')).toBeVisible();
  expect(await sideways(office.page), 'book editor').toBeLessThanOrEqual(0);
});
