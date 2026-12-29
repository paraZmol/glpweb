// Field conditions of the payment at the door (PLAN 4.5, fase-4/avisos-bajos): a short phone, the
// number pad open, toasts stacked at the top, the signal that goes and comes, a thumb on a toast
// and a large system text. The number pad is played by resizing the window (what Android Chrome
// does with a resizing keyboard): a real keyboard is on the manual list. EVERYTHING IS INVENTED.
import { expect, type Page, type TestInfo } from '@playwright/test';
import { backdateArrivalAsAdmin } from '../../support/emulator';
import { type Actors, runOncePerActorDevices, test } from '../support/actors';
import { isInPlainView } from '../support/in-plain-view';
import { carrying, pendingCards } from '../support/own-shop-orders';
import { streetScene } from './street';

test.skip(
  process.env.E2E_EMULATORS !== 'true' || process.env.E2E_ORDERS === 'closed',
  'Needs the seeded emulators with ordering open: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();
test.slow();

const SHORT = { width: 360, height: 640 };
const TALL = { width: 390, height: 844 };
const PAD_LEFT = 0.55; // of the height, what the number pad leaves
const STILL_FRAMES = 30;

const toasts = (page: Page) => page.locator('[data-sonner-toast]');
const toaster = (page: Page) => page.locator('[data-sonner-toaster]');
const amountField = (page: Page) => page.getByLabel('¿Con cuánto pagó?');
const shortLine = (page: Page) => page.getByText(/^No alcanza: faltan S\/\s20\.00\.$/);
const goToPayment = (page: Page) => page.getByRole('button', { name: 'Ir al cobro' });

/** Until the scroll, the window and the toasts stay put over many frames in a row. */
const settle = (page: Page) =>
  page.evaluate(async (frames) => {
    let same = 0;
    let last = '';
    while (same < frames) {
      await new Promise((done) => requestAnimationFrame(done));
      const boxes = [...document.querySelectorAll('[data-sonner-toast]')].map(
        (node) => node.getBoundingClientRect().top,
      );
      const now = [window.scrollY, window.innerHeight, ...boxes].join();
      same = now === last ? same + 1 : 0;
      last = now;
    }
  }, STILL_FRAMES);

/**
 * A driver at the door with the 30 s over and three toasts stacked: "Es tuyo", "Vas en camino"
 * and "Avisamos que llegaste". A pointer held down on the stack stops their clocks, without
 * opening it, so they stay until `release`.
 */
async function atTheDoorWithToasts(
  actors: Actors,
  testInfo: TestInfo,
  screen: { width: number; height: number },
) {
  const { shop, orderId, driver } = await streetScene(actors, testInfo, {
    yapePlinPhone: '900000078',
  });
  const { page } = driver;
  await page.setViewportSize(screen);
  await pendingCards(page)
    .first()
    .getByRole('button', { name: /^Aceptar/ })
    .tap();
  await expect(toasts(page)).toHaveCount(1);
  await toaster(page).dispatchEvent('pointerdown');
  // The step taken on accepting is read under the first toast, not behind it.
  await settle(page);
  expect(await isInPlainView(page.getByText(/^Pedido · Por salir/))).toBe(true);
  await page.getByRole('button', { name: 'Voy en camino' }).tap();
  await page.getByRole('button', { name: 'Llegué' }).tap();
  await expect(carrying(page, 'Llegaste')).toBeVisible();
  await backdateArrivalAsAdmin(shop.id, orderId);
  await expect(goToPayment(page)).toBeVisible();
  await expect(toasts(page)).toHaveCount(3);
  // The driver sees one at a time, the newest: three stacked covered the amount.
  await expect(page.locator('[data-sonner-toast][data-visible="true"]')).toHaveCount(1);
  return driver;
}

const release = async (page: Page) => {
  await toaster(page).dispatchEvent('pointerup');
  await expect(toasts(page)).toHaveCount(0, { timeout: 30_000 });
};

/** Cash, a short amount in the field with the focus, and then the number pad. */
async function typeShortAmount(page: Page, screen: { width: number; height: number }) {
  await page.getByRole('radio', { name: 'Efectivo' }).tap();
  await amountField(page).tap();
  await page.setViewportSize({ ...screen, height: Math.round(screen.height * PAD_LEFT) });
  await amountField(page).pressSequentially('30');
  await settle(page);
}

const expectAmountAndLineSeen = async (page: Page) => {
  await expect.poll(() => isInPlainView(amountField(page))).toBe(true);
  await expect.poll(() => isInPlainView(shortLine(page))).toBe(true);
};

for (const screen of [SHORT, TALL]) {
  test(`${screen.width}×${screen.height}: number pad and three toasts, the signal goes and comes, the toasts fade and nothing moves`, async ({
    actors,
  }, testInfo) => {
    const { page, context, errors } = await atTheDoorWithToasts(actors, testInfo, screen);
    await typeShortAmount(page, screen);
    await expectAmountAndLineSeen(page);

    await context.setOffline(true);
    await expect(page.locator('[data-offline-banner]')).toBeVisible();
    await settle(page);
    await expectAmountAndLineSeen(page);
    await context.setOffline(false);
    await expect(page.locator('[data-offline-banner]')).toHaveCount(0);
    await settle(page);
    await expectAmountAndLineSeen(page);
    await expect(amountField(page)).toHaveValue('30');

    const where = () => amountField(page).evaluate((node) => node.getBoundingClientRect().top);
    const before = await where();
    await release(page);
    await settle(page);
    expect(await where()).toBe(before);

    // Without toasts, "Ir al cobro" from the top lands in plain view too.
    await amountField(page).blur();
    await page.setViewportSize(screen);
    await page.evaluate(() => window.scrollTo(0, 0));
    await goToPayment(page).tap();
    await expect(amountField(page)).toBeFocused();
    await settle(page);
    await expectAmountAndLineSeen(page);
    expect(errors).toEqual([]);
  });
}

/** What the focused control has over it, or null when a finger on it would hit it. */
const coveredFocus = (page: Page) =>
  page.evaluate(() => {
    const element = document.activeElement;
    if (!element || element === document.body) return null;
    const box = element.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const isClear = [box.top + 4, box.top + box.height / 2, box.bottom - 4].every((y) => {
      const hit = document.elementFromPoint(x, y);
      return hit !== null && (element.contains(hit) || hit.contains(element));
    });
    if (isClear) return null;
    const name = element.getAttribute('aria-label') ?? element.textContent ?? element.tagName;
    return `${name.slice(0, 40)} ${Math.round(box.top)}-${Math.round(box.bottom)}`;
  });

async function walkBothWays(page: Page): Promise<string[]> {
  const covered: string[] = [];
  await page.evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur();
    window.scrollTo(0, 0);
  });
  const presses = [...Array<string>(18).fill('Tab'), ...Array<string>(18).fill('Shift+Tab')];
  for (const key of presses) {
    await page.keyboard.press(key);
    await settle(page);
    const found = await coveredFocus(page);
    if (found) covered.push(`${key}: ${found}`);
  }
  return covered;
}

test('360×640: Tab and Shift+Tab with three toasts leave nothing under them or under a bar, online and offline', async ({
  actors,
}, testInfo) => {
  const { page, context } = await atTheDoorWithToasts(actors, testInfo, SHORT);
  await page.getByRole('radio', { name: 'Efectivo' }).tap();
  expect(await walkBothWays(page)).toEqual([]);
  await context.setOffline(true);
  await expect(page.locator('[data-offline-banner]')).toBeVisible();
  expect(await walkBothWays(page)).toEqual([]);
  await expect(toasts(page)).toHaveCount(3);
});

// BAJO, fixed 2026-12-28: with the system text at 125 % the 7rem of the top is 140 px, more than
// the toasts need, and the field with its line no longer fits over the bottom bar: "No alcanza"
// is cut. Without toasts (5.5rem) the same phone shows both.
test('360×640, text at 125 %: number pad and toasts, the amount and "No alcanza" stay in view', async ({
  actors,
}, testInfo) => {
  const { page } = await atTheDoorWithToasts(actors, testInfo, SHORT);
  await page.addStyleTag({ content: 'html { font-size: 20px }' });
  await typeShortAmount(page, SHORT);
  await expect(amountField(page)).toBeFocused();
  expect(await isInPlainView(amountField(page))).toBe(true);
  expect(await isInPlainView(shortLine(page))).toBe(true);
});

// BAJO, fixed 2026-12-28: touching a toast after writing the amount makes the next press of "Ir
// al cobro" get lost. On its mousedown the toasts give the focus back to the amount, the bar of
// "Entregado" unpins and the finger comes up over something else: the click never reaches it.
test('360×640: after touching a toast, "Ir al cobro" still goes to the amount', async ({
  actors,
}, testInfo) => {
  const { page } = await atTheDoorWithToasts(actors, testInfo, SHORT);
  await page.getByRole('radio', { name: 'Efectivo' }).tap();
  await amountField(page).tap();
  await amountField(page).fill('30');
  await toaster(page).dispatchEvent('pointerup');
  await toasts(page)
    .first()
    .tap({ position: { x: 100, y: 20 } });
  await page.evaluate(() => window.scrollTo(0, 0));
  await settle(page);
  await expect(goToPayment(page)).toBeInViewport();
  // A real touch at the place of the button: what a thumb does, wherever the page goes then.
  const box = await goToPayment(page).boundingBox();
  if (!box) throw new Error('"Ir al cobro" has no box');
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  await expect(amountField(page)).toBeFocused();
  await settle(page);
  expect(await isInPlainView(amountField(page))).toBe(true);
});

// BAJO, fixed 2026-12-28, older than this branch: on the driver's phone the toasts come in
// 0.5 rem from the top, over the strip that says there is no connection.
test('360×640: the "Sin conexión" strip is read while a toast is on screen', async ({
  actors,
}, testInfo) => {
  const { page, context } = await atTheDoorWithToasts(actors, testInfo, SHORT);
  await context.setOffline(true);
  const strip = page.locator('[data-offline-banner]');
  await expect(strip).toBeVisible();
  await settle(page);
  await expect(toasts(page)).toHaveCount(3);
  expect(await isInPlainView(strip)).toBe(true);
});

// BAJO, fixed 2026-12-28: a browser with its address bar (560 px of page) whose number pad
// leaves 260 px: with toasts, the 7rem of the top push "No alcanza" under the bottom bar. With
// the 5.5rem of before, or without toasts, both fit.
test('360×560 left in 260 by the pad, with toasts: the amount and "No alcanza" stay in view', async ({
  actors,
}, testInfo) => {
  const screen = { width: 360, height: 560 };
  const { page } = await atTheDoorWithToasts(actors, testInfo, screen);
  await page.getByRole('radio', { name: 'Efectivo' }).tap();
  await amountField(page).tap();
  await amountField(page).fill('30');
  await page.setViewportSize({ width: 360, height: 260 });
  await settle(page);
  expect(await isInPlainView(amountField(page))).toBe(true);
  expect(await isInPlainView(shortLine(page))).toBe(true);
});

// BAJO, fixed 2026-12-28, older than this branch: with the text at 125 % the five names of the
// driver's bottom bar run into each other at 360 px.
test('360×640, text at 125 %: the names of the bottom bar do not run into each other', async ({
  actors,
}, testInfo) => {
  const { driver } = await streetScene(actors, testInfo);
  const { page } = driver;
  await page.setViewportSize(SHORT);
  await page.addStyleTag({ content: 'html { font-size: 20px }' });
  const links = page.locator('[data-bottom-nav] a');
  await expect(links).toHaveCount(5);
  // The gap between the written names, from left to right: negative when two overlap.
  const gaps = () =>
    links.evaluateAll((nodes) => {
      const texts = nodes.map((node) => {
        const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
        const range = document.createRange();
        range.selectNodeContents(walker.nextNode() ?? node);
        return range.getBoundingClientRect();
      });
      return texts.slice(1).map((box, index) => box.left - (texts[index]?.right ?? 0));
    });
  await settle(page);
  expect(Math.min(...(await gaps()))).toBeGreaterThan(0);
});
