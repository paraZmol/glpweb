// role-walker: walk of fase-4/avisos-bajos on a narrow phone with the text at 125 % (the browser's
// own font size at 20 px). What the walk found, fixed in fase-4/texto-grande. Each actor opens
// its own device: it runs once, under the desktop project. EVERYTHING IS INVENTED.
import { expect, type Locator, type TestInfo } from '@playwright/test';
import { backdateArrivalAsAdmin } from '../../support/emulator';
import { patchDocument } from '../support/emulator-admin';
import { streetScene } from '../field/street';
import { type Actors, runOncePerActorDevices, test } from '../support/actors';
import { carrying, orderPath, pendingCards, sendOrderTo, TOTAL } from '../support/own-shop-orders';

test.skip(
  process.env.E2E_EMULATORS !== 'true' || process.env.E2E_ORDERS === 'closed',
  'Needs the seeded emulators with ordering open: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();

async function driverWithLargeText(actors: Actors, testInfo: TestInfo) {
  const scene = await streetScene(actors, testInfo, { yapePlinPhone: '900000077' });
  const { page, context } = scene.driver;
  await page.setViewportSize({ width: 360, height: 640 });
  const cdp = await context.newCDPSession(page);
  await cdp.send('Page.enable');
  await cdp.send('Page.setFontSizes', { fontSizes: { standard: 20, fixed: 20 } });
  return { ...scene, page };
}

/** How far past the right edge of the screen, or of the control itself, its content reaches. */
const spillOf = (control: Locator) =>
  control.evaluate((element) => {
    const box = element.getBoundingClientRect();
    // What it shows: a field has no nodes inside (its own box), and words only for a screen
    // reader (`sr-only`, clipped) are not on screen. Read from the inner span of a button too.
    const shown = (node: Node): Node[] =>
      node instanceof HTMLElement && node.classList.contains('sr-only')
        ? []
        : node instanceof HTMLElement && node.childNodes.length > 0
          ? [...node.childNodes].flatMap(shown)
          : [node];
    const rects = [...element.childNodes].flatMap(shown).map((node) => {
      const range = document.createRange();
      range.selectNode(node);
      return range.getBoundingClientRect();
    });
    const left = Math.min(box.left, ...rects.map((rect) => rect.left));
    const right = Math.max(box.right, ...rects.map((rect) => rect.right));
    return Math.max(
      0,
      Math.round(box.right - document.documentElement.clientWidth),
      Math.round(right - box.right),
      Math.round(box.left - left),
    );
  });

test('360 wide, large text: the fields of "Tu cuenta" fit the screen', async ({
  actors,
}, testInfo) => {
  const { page } = await driverWithLargeText(actors, testInfo);
  await page.getByRole('link', { name: 'Cuenta' }).click();
  const name = page.getByLabel('Nombre');
  await expect(name).toBeVisible();
  expect.soft(await spillOf(name)).toBe(0);
  // Every card, and every button in them ("Registrar mi distribuidora" took one line and more).
  const cards = page.locator('main section');
  const spills = await cards.evaluateAll((sections) =>
    sections.flatMap((section) =>
      [section, ...section.querySelectorAll('a, button')].map((element) => {
        const right = element.getBoundingClientRect().right;
        return Math.max(0, Math.round(right - document.documentElement.clientWidth));
      }),
    ),
  );
  expect(Math.max(...spills)).toBe(0);
});

test('360 wide, large text: the button of past settlements fits the screen', async ({
  actors,
}, testInfo) => {
  const { page } = await driverWithLargeText(actors, testInfo);
  await page.getByRole('link', { name: 'Jornada', exact: true }).click();
  const past = page.getByRole('button', { name: 'Ver mis liquidaciones anteriores' });
  await expect(past).toBeVisible();
  expect(await spillOf(past)).toBe(0);
});

test('360 wide, large text: at the door, the call button holds its words and the amount its "S/"', async ({
  actors,
}, testInfo) => {
  test.setTimeout(120_000);
  const { page, shop, orderId } = await driverWithLargeText(actors, testInfo);
  await pendingCards(page)
    .first()
    .getByRole('button', { name: /^Aceptar/ })
    .tap();
  await page.getByRole('button', { name: 'Voy en camino' }).tap();
  await page.getByRole('button', { name: 'Llegué' }).tap();
  await expect(carrying(page, 'Llegaste')).toBeVisible();
  await backdateArrivalAsAdmin(shop.id, orderId);
  const call = page.getByRole('link', { name: /Llama a la central/ });
  await expect(call).toBeVisible();
  expect.soft(await spillOf(call)).toBe(0);
  expect.soft(await spillOf(page.getByRole('link', { name: /^WhatsApp/ }))).toBe(0);
  const question = page.getByText(/^¿Cómo pagó S\//);
  const linesOfTheAmount = await question.evaluate((element) => {
    // React writes the question in several text nodes: the amount is the one with "S/".
    const amount = [...element.childNodes].find((node) => node.textContent?.includes('S/'));
    const range = document.createRange();
    range.selectNodeContents(amount!);
    return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
  });
  expect.soft(linesOfTheAmount).toBe(1);

  // The ways of paying do not fit in a row: one column of equal boxes, and choosing one moves none.
  const boxesOfTheWays = () =>
    // Laid-out place, not the drawn one: the press shrinks a box for a moment and choosing cash
    // scrolls the amount into view.
    page.getByRole('radio').evaluateAll((ways) =>
      ways.map((way) => {
        const box = way as HTMLElement;
        return [box.offsetLeft, box.offsetWidth, box.offsetTop].join();
      }),
    );
  const before = await boxesOfTheWays();
  expect.soft(new Set(before.map((box) => box.split(',').slice(0, 2).join())).size).toBe(1);
  await page.getByRole('radio', { name: 'Efectivo' }).tap();
  expect.soft(await boxesOfTheWays()).toEqual(before);

  // On two lines "Entregado" stands over "S/ 50.00": the dot between them is out of sight.
  const dot = await page.getByRole('button', { name: /^Entregado · S\// }).evaluate((button) => {
    const mark = button.querySelector('[data-dot]')!.getBoundingClientRect();
    const clip = button.querySelector('[data-dot]')!.closest('[aria-hidden="true"]')!;
    const room = clip.getBoundingClientRect();
    return { isHidden: mark.right <= room.left + 1, lines: Math.round(room.height / mark.height) };
  });
  expect.soft(dot).toEqual({ isHidden: true, lines: 2 });
});

test('the held "new order" notice is dropped when that order is gone before the receipt leaves', async ({
  actors,
}, testInfo) => {
  test.fail(
    true,
    'BAJO: "Entró un pedido nuevo." comes up over "No hay pedidos por tomar." when the order was cancelled or taken while the notice waited',
  );
  test.setTimeout(120_000);
  const { shop, orderId, driver, customer } = await streetScene(actors, testInfo);
  const { page } = driver;
  await pendingCards(page)
    .first()
    .getByRole('button', { name: /^Aceptar/ })
    .click();
  await page.getByRole('button', { name: 'Voy en camino' }).click();
  await page.getByRole('button', { name: 'Llegué' }).click();
  await expect(carrying(page, 'Llegaste')).toBeVisible();
  await backdateArrivalAsAdmin(shop.id, orderId);
  await page.getByRole('radio', { name: 'Efectivo' }).click();
  await page.getByRole('button', { name: 'Justo' }).click();
  await page.getByRole('button', { name: `Entregado · ${TOTAL}` }).click();
  const receipt = page.locator('[data-sonner-toast]').filter({ hasText: 'Cobraste' });
  // A finger resting on the receipt stops its clock while the next order comes and goes.
  await receipt.hover();
  const next = await sendOrderTo(customer.page, shop);
  await expect(pendingCards(page)).toHaveCount(1);
  await patchDocument(orderPath(shop, next), { status: 'cancelled' });
  await expect(pendingCards(page)).toHaveCount(0);

  await page.mouse.move(0, 0);
  await expect(receipt).toHaveCount(0, { timeout: 30_000 });

  const isTold = await page
    .locator('[data-sonner-toast]')
    .filter({ hasText: /pedido nuevo|pedidos nuevos/ })
    .waitFor({ timeout: 5_000 })
    .then(
      () => true,
      () => false,
    );
  expect(isTold).toBe(false);
});
