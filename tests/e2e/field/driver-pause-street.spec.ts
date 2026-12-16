import { expect, type Page } from '@playwright/test';
import { runOncePerActorDevices, test } from '../support/actors';
import { PAUSED } from '../support/shift-day';
import { staffOf } from '../support/own-shop-orders';
import { freezeScreen, lookAway } from '../support/tab-visibility';
import { loseAnswerOfNextCommit, loseSignalOnNextWrite, restoreSignal } from './street';
import {
  PAUSE_WAIT,
  secondsSaid,
  shiftScene,
  skipPausePace,
  storedShiftStatus,
} from './shift-street';

test.skip(
  process.env.E2E_EMULATORS !== 'true' || process.env.E2E_ORDERS === 'closed',
  'Needs the seeded emulators with ordering open: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();
test.slow();

// Field conditions of the pause (field-tester, PLAN 5.3): a bad road, a phone that sleeps, the
// office pausing while the driver is not looking. EVERYTHING HERE IS INVENTED.

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const OFFLINE_PAUSE = 'Sin conexión: para pausar o reanudar necesitas internet.';

test('without signal the pause and the resume say why they wait, and both work when it is back', async ({
  actors,
}, testInfo) => {
  const scene = await shiftScene(actors, testInfo);
  const { page, context } = scene.driver;
  await skipPausePace(scene);
  await expect(button(page, 'Pausar jornada')).toBeEnabled();

  await context.setOffline(true);
  await expect(page.getByText(OFFLINE_PAUSE)).toBeVisible();
  await expect(button(page, 'Pausar jornada')).toBeDisabled();
  await context.setOffline(false);
  await expect(button(page, 'Pausar jornada')).toBeEnabled();
  await button(page, 'Pausar jornada').click();
  await expect(page.getByText(PAUSED)).toBeVisible();
  expect(await storedShiftStatus(scene)).toBe('paused');

  // Paused and without signal: the pause is still read, "Reanudar" waits and says why.
  await skipPausePace(scene);
  await context.setOffline(true);
  await expect(page.getByText(PAUSED)).toBeVisible();
  await expect(page.getByText(OFFLINE_PAUSE)).toBeVisible();
  await expect(button(page, 'Reanudar')).toBeDisabled();
  await context.setOffline(false);
  await expect(button(page, 'Reanudar')).toBeEnabled();
  await button(page, 'Reanudar').click();
  await expect(page.getByText(PAUSED)).toHaveCount(0);
  expect(await storedShiftStatus(scene)).toBe('approved');
  expect(scene.driver.errors).toEqual([]);
});

test('the signal drops right as the driver presses "Pausar jornada": no endless spinner, a valid state and the screen says which', async ({
  actors,
}, testInfo) => {
  const scene = await shiftScene(actors, testInfo);
  const { page, context } = scene.driver;
  await skipPausePace(scene);
  await expect(button(page, 'Pausar jornada')).toBeEnabled();
  await loseSignalOnNextWrite(context);

  await button(page, 'Pausar jornada').click();

  await expect(button(page, 'Guardando…')).toHaveCount(0, { timeout: 45_000 });
  await expect(page.getByText(/conexión|internet/i).first()).toBeVisible();
  await expect(page.locator('body')).not.toContainText(/FirebaseError|unavailable|deadline/i);
  await restoreSignal(context);
  // Not paused on the screen only: whatever the server holds, the screen ends up saying it.
  expect(['approved', 'paused']).toContain(await storedShiftStatus(scene));
  await expect(button(page, /Pausar jornada|Reanudar/)).toBeVisible();
  expect(scene.driver.errors).toEqual([]);
});

test('the pause reaches the server but the answer is lost: the screen learns it is paused by itself', async ({
  actors,
}, testInfo) => {
  const scene = await shiftScene(actors, testInfo);
  const { page, context } = scene.driver;
  await skipPausePace(scene);
  await expect(button(page, 'Pausar jornada')).toBeEnabled();
  await loseAnswerOfNextCommit(context);

  await button(page, 'Pausar jornada').click();
  await expect(button(page, 'Guardando…')).toHaveCount(0, { timeout: 45_000 });
  await expect.poll(() => storedShiftStatus(scene)).toBe('paused');
  await restoreSignal(context);

  await expect(page.getByText(PAUSED)).toBeVisible({ timeout: 30_000 });
  await expect(button(page, 'Reanudar')).toBeVisible();
  expect(scene.driver.errors).toEqual([]);
});

test('the 10 s pace: a double tap pauses once, the wait survives a reload and a lost signal, and ends by itself', async ({
  actors,
}, testInfo) => {
  const scene = await shiftScene(actors, testInfo);
  const { page, context } = scene.driver;
  await skipPausePace(scene);
  await expect(button(page, 'Pausar jornada')).toBeEnabled();

  const pause = button(page, 'Pausar jornada');
  await pause.click();
  await pause.click({ force: true, timeout: 1_000 }).catch(() => undefined);
  await expect(page.getByText(PAUSED)).toBeVisible();
  const startedAt = Date.now();
  await expect(page.getByText(PAUSE_WAIT)).toBeVisible();
  await expect(button(page, 'Reanudar')).toBeDisabled();
  expect(await storedShiftStatus(scene)).toBe('paused');

  // A reload and a lost signal do not give the button back early: the wait is read from the
  // shift's stored last change, not restarted and not forgotten.
  await page.reload();
  await expect(page.getByText(PAUSED)).toBeVisible();
  await expect(button(page, 'Reanudar')).toBeDisabled();
  const afterReload = await secondsSaid(page, PAUSE_WAIT);
  expect(afterReload).not.toBeNull();
  expect(afterReload as number).toBeLessThanOrEqual(10);
  await context.setOffline(true);
  await page.waitForTimeout(1_500);
  await context.setOffline(false);
  expect(Date.now() - startedAt < 9_000 ? await button(page, 'Reanudar').isDisabled() : true).toBe(
    true,
  );
  // And it opens by itself, nobody reloads.
  await expect(button(page, 'Reanudar')).toBeEnabled({ timeout: 15_000 });
  await expect(page.getByText(PAUSE_WAIT)).toHaveCount(0);
  expect(scene.driver.errors).toEqual([]);
});

test('a reload in the middle of the pause keeps the pause and offers the resume', async ({
  actors,
}, testInfo) => {
  const scene = await shiftScene(actors, testInfo);
  const { page } = scene.driver;
  await skipPausePace(scene);
  await button(page, 'Pausar jornada').click();
  await expect(page.getByText(PAUSED)).toBeVisible();
  await skipPausePace(scene);

  await page.reload();

  await expect(page.getByText(PAUSED)).toBeVisible();
  await expect(button(page, 'Reanudar')).toBeEnabled();
  await page.goto('/reparto/jornada');
  await expect(page.getByText(PAUSED)).toBeVisible();
  await expect(button(page, 'Reanudar')).toBeEnabled();
  expect(scene.driver.errors).toEqual([]);
});

test('the tab sleeps during the pause wait: the timer catches up and the resume is open on return', async ({
  actors,
}, testInfo) => {
  const scene = await shiftScene(actors, testInfo);
  const { page } = scene.driver;
  await skipPausePace(scene);
  await button(page, 'Pausar jornada').click();
  await expect(page.getByText(PAUSED)).toBeVisible();
  await expect(button(page, 'Reanudar')).toBeDisabled();
  await freezeScreen(page);
  await expect(page.getByText(PAUSED)).toBeVisible();

  await lookAway(page, 'hidden');
  await page.waitForTimeout(11_000);
  await lookAway(page, 'visible');

  // Back after the pace: no reload, no waiting for the next second to be nice.
  await expect(button(page, 'Reanudar')).toBeEnabled({ timeout: 3_000 });
  await expect(page.getByText(PAUSE_WAIT)).toHaveCount(0);
  expect(scene.driver.errors).toEqual([]);
});

test('the office pauses while the driver tab is in the background: on return the pause is read, with no reload', async ({
  actors,
}, testInfo) => {
  const scene = await shiftScene(actors, testInfo);
  const { page } = scene.driver;
  const central = await staffOf(actors, scene.shop, 'central', '/central');
  await skipPausePace(scene);
  await freezeScreen(page);
  await expect(button(page, 'Pausar jornada')).toBeEnabled();
  await lookAway(page, 'hidden');

  const name = scene.shop.person('uno').displayName;
  await central.page.goto('/central/jornadas');
  await button(central.page, `Pausar a ${name}`).click();
  await button(central.page, 'Pausar jornada').click();
  await expect.poll(() => storedShiftStatus(scene)).toBe('paused');

  await lookAway(page, 'visible');

  await expect(page.getByText(PAUSED)).toBeVisible({ timeout: 10_000 });
  await expect(button(page, 'Pausar jornada')).toHaveCount(0);
  expect([scene.driver, central].flatMap((person) => person.errors)).toEqual([]);
});
