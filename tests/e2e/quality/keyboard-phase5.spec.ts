// Quality (testing-strategy §7): the screens of phase 5 with the keyboard alone: the owner's
// settlement (form, odometer group, question and the way back) and the driver's pause button
// (kept focusable while it waits) and "Ver más" of the end of the shift. The focus must show a
// ring and must never fall to the page when the control it was on goes away.
import { expect, type Page } from '@playwright/test';
import { DESKTOP, runOncePerActorDevices, test } from '../support/actors';
import { driverWorld } from '../support/driver-world';
import { patchDocument, uniqueTag } from '../support/emulator-admin';
import { NORTE } from '../support/order-fixtures';
import { openAs, plant } from '../support/plant-walk';
import { writeShift } from '../support/shift-day';
import { comesAfter, tabTo } from '../support/tab-to';

test.skip(
  process.env.E2E_EMULATORS !== 'true' || process.env.E2E_ORDERS === 'closed',
  'Needs the seeded emulators with ordering open: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();
test.slow();

/** Where the focus is: a control of the page, or nowhere (the page itself). */
const focusOn = (page: Page) =>
  page.evaluate(() => {
    const element = document.activeElement;
    if (!element || element === document.body) return 'nowhere';
    return `${element.tagName.toLowerCase()}:${(element.getAttribute('aria-label') ?? element.textContent ?? '').trim().slice(0, 40)}`;
  });

test('the owner settles with the keyboard: the order of the form, the odometer group and the way back keep the focus', async ({
  actors,
}, testInfo) => {
  const shop = await plant(uniqueTag(testInfo));
  const shiftId = await writeShift(shop, 'reparto', 'closing');
  const owner = await openAs(actors, shop, 'titular', DESKTOP);
  const page = owner.page;
  await page.goto(`/central/jornadas/${shiftId}`);
  const full = page.getByLabel('Llenos devueltos');
  const cash = page.getByLabel('Efectivo recibido');
  const toggle = page.getByRole('button', { name: 'Corregir kilometraje (solo si está mal)' });
  await tabTo(page, full);
  await page.keyboard.type('3');
  await tabTo(page, page.getByLabel('Vacíos recibidos'));
  await page.keyboard.type('0');
  await tabTo(page, cash);
  await page.keyboard.type('0');
  expect(await comesAfter(full, cash), 'balones first, then the cash').toBe(true);
  await tabTo(page, toggle);
  expect(await comesAfter(cash, toggle), 'the odometers come last').toBe(true);
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await page.keyboard.press('Enter');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  expect(await focusOn(page)).toContain('Corregir kilometraje');
  await tabTo(page, page.getByLabel('Kilometraje de salida'));
  await page.keyboard.press('Enter');

  const ask = page.getByRole('button', { name: 'Liquidar jornada' });
  await tabTo(page, ask);
  await page.keyboard.press('Enter');
  const question = page.getByRole('group', { name: '¿Liquidar la jornada?' });
  await expect(question).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Volver a revisar' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(question).toHaveCount(0);
  // The question is gone: the focus goes to the button that asked it, never to the page.
  await expect(ask).toBeFocused();
  expect(owner.errors).toEqual([]);
});

test('the driver: the pause button stays focusable while it waits and the end of the shift opens "Ver más" by keyboard', async ({
  actors,
}, testInfo) => {
  const { driver, shiftId } = await driverWorld(actors, testInfo);
  const page = driver.page;
  const pause = page.getByRole('button', { name: 'Pausar jornada' });
  // The wait runs 10 s from the shift's last change, and on a slow machine the setup above can
  // take longer than that: the change is stamped now, 10 s ahead (as a phone whose clock runs
  // behind the server's sees it), so the wait is still on when the keyboard reaches the button.
  await patchDocument(`distributors/${NORTE.id}/shifts/${shiftId}`, {
    updatedAt: new Date(Date.now() + 10_000),
  });
  await tabTo(page, pause);
  // A shift written just now: the pause waits some seconds, focusable (aria-disabled) and doing
  // nothing when pressed; its reason is read from the button.
  await expect(pause).toHaveAttribute('aria-disabled', 'true');
  await expect(pause).toHaveAttribute('aria-describedby', /.+/);
  await page.keyboard.press('Enter');
  await expect(pause).toBeVisible();
  await expect(pause).toBeFocused();
  await expect(pause).not.toHaveAttribute('aria-disabled', 'true', { timeout: 40_000 });
  await page.keyboard.press('Enter');
  const resume = page.getByRole('button', { name: 'Reanudar' });
  await expect(resume).toBeVisible();
  expect(await focusOn(page), 'the focus is not thrown away by the pause').not.toBe('nowhere');
  await expect(resume).toBeFocused();

  await page.goto('/reparto/jornada');
  const more = page.getByText('Ver más', { exact: true });
  await tabTo(page, more);
  await page.keyboard.press('Enter');
  await expect(page.locator('details[open]')).toHaveCount(1);
  await page.keyboard.press('Enter');
  await expect(page.locator('details[open]')).toHaveCount(0);
  await tabTo(page, page.getByLabel('Kilometraje de llegada'));
  expect(driver.errors).toEqual([]);
});
