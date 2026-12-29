// role-walker: walk of fase-4/avisos-bajos on a narrow phone with the text at 125 % (the browser's
// own font size at 20 px). What the walk found and is still open is `test.fail`. Each actor opens
// its own device: it runs once, under the desktop project. EVERYTHING IS INVENTED.
import { expect, type Locator, type TestInfo } from '@playwright/test';
import { backdateArrivalAsAdmin } from '../../support/emulator';
import { streetScene } from '../field/street';
import { type Actors, runOncePerActorDevices, test } from '../support/actors';
import { carrying, pendingCards } from '../support/own-shop-orders';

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
    const range = document.createRange();
    range.selectNodeContents(element);
    const content = range.getBoundingClientRect();
    return Math.max(
      0,
      Math.round(box.right - document.documentElement.clientWidth),
      Math.round(content.right - box.right),
      Math.round(box.left - content.left),
    );
  });

test('360 wide, large text: the fields of "Tu cuenta" fit the screen', async ({
  actors,
}, testInfo) => {
  test.fail(true, 'MEDIO: at 125 % the cards of /cuenta are wider than a 360 px screen and cut');
  const { page } = await driverWithLargeText(actors, testInfo);
  await page.getByRole('link', { name: 'Cuenta' }).click();
  const name = page.getByLabel('Nombre');
  await expect(name).toBeVisible();
  expect(await spillOf(name)).toBe(0);
});

test('360 wide, large text: the button of past settlements fits the screen', async ({
  actors,
}, testInfo) => {
  test.fail(true, 'BAJO: "Ver mis liquidaciones anteriores" runs off a 360 px screen at 125 %');
  const { page } = await driverWithLargeText(actors, testInfo);
  await page.getByRole('link', { name: 'Jornada' }).click();
  const past = page.getByRole('button', { name: 'Ver mis liquidaciones anteriores' });
  await expect(past).toBeVisible();
  expect(await spillOf(past)).toBe(0);
});

test('360 wide, large text: at the door, the call button holds its words and the amount its "S/"', async ({
  actors,
}, testInfo) => {
  test.fail(true, 'BAJO: "¿Problemas? Llama a la central" spills out; "S/" parts from its figure');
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
  const question = page.getByText(/^¿Cómo pagó S\//);
  const linesOfTheAmount = await question.evaluate((element) => {
    // React writes the question in several text nodes: the amount is the one with "S/".
    const amount = [...element.childNodes].find((node) => node.textContent?.includes('S/'));
    const range = document.createRange();
    range.selectNodeContents(amount!);
    return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
  });
  expect.soft(linesOfTheAmount).toBe(1);
});
