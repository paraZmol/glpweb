// Quality (testing-strategy §7, CLAUDE.md "free quota"): the live screens of phase 4 (the board
// and the shifts of the central, the driver's home with its waiting shift or its order in hand,
// the customer following an order). For each one, in a cold context: documents read on opening,
// documents read while it stays open (a listener must be quiet), documents read while the tab is
// hidden (none: the listener is closed) and on coming back; also the console stays clean and
// nothing scrolls sideways at 360 px. It runs once, under the desktop project.
import { expect, test as base } from '@playwright/test';
import { reportMeasure } from '../support/measure';
import { SEED_ORDER_IDS } from '../../seed/data';
import { type SeedUserKey } from '../support/sign-in';
import { runOncePerActorDevices, test } from '../support/actors';
import { countFirestoreReads } from '../support/firestore-reads';
import { lookAway, makeLookable } from '../support/tab-visibility';

void base;
test.skip(
  process.env.E2E_EMULATORS !== 'true' || process.env.E2E_ORDERS === 'closed',
  'Needs the seeded emulators with ordering open: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();

/** Windows of observation (nothing is waited for: what they show is that nothing arrives). */
const OBSERVATION_MS = 8_000;
const HIDDEN_MS = 3_000;

/**
 * `opens`: most documents a cold opening may bring (the account's own documents and the screen's
 * queries, which are limited in src/data; rules reads are not documents of the page).
 */
const SCREENS = [
  { who: 'ownerA', path: '/central/pedidos', ready: 'Por asignar', opens: 30 },
  { who: 'ownerA', path: '/central/jornadas', ready: 'Por aprobar', opens: 30 },
  {
    who: 'driverB',
    path: '/reparto/jornada',
    ready: 'Esperando que la central apruebe tu salida.',
    opens: 12,
  },
  { who: 'driverA', path: '/reparto', ready: 'Tu reparto.', opens: 12 },
  {
    who: 'customer',
    path: `/pedidos/${SEED_ORDER_IDS.pendingB}?d=gas-demo-sur`,
    ready: 'Esperando repartidor.',
    opens: 8,
  },
] as const satisfies readonly {
  who: SeedUserKey;
  path: string;
  ready: string | RegExp;
  opens: number;
}[];

for (const screen of SCREENS) {
  test(`${screen.who} ${screen.path}: reads, quiet when hidden, clean console, no sideways scroll`, async ({
    actors,
  }, testInfo) => {
    const { page } = await actors.openSeed(screen.who);
    const problems: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') problems.push(message.text());
    });
    await makeLookable(page);
    const reads = await countFirestoreReads(page);
    await page.goto(screen.path);
    await expect(page.getByText(screen.ready).first()).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: /^Cargando/ })).toHaveCount(0);
    await expect.poll(() => reads.unansweredQueries()).toBe(0);
    // The first load is over when nothing else arrives for a moment (contacts are read by id
    // right after their orders, outside the query the screen waits for).
    let onOpen = await reads.total();
    await expect
      .poll(async () => {
        const before = onOpen;
        await page.waitForTimeout(1_500);
        onOpen = await reads.total();
        return onOpen - before;
      })
      .toBe(0);

    await page.waitForTimeout(OBSERVATION_MS);
    const whileOpen = (await reads.total()) - onOpen;

    await lookAway(page, 'hidden');
    await page.waitForTimeout(HIDDEN_MS);
    const whileHidden = (await reads.total()) - onOpen - whileOpen;
    await lookAway(page, 'visible');
    await expect.poll(() => reads.unansweredQueries()).toBe(0);
    await page.waitForTimeout(HIDDEN_MS);
    const onReturn = (await reads.total()) - onOpen - whileOpen - whileHidden;

    await page.setViewportSize({ width: 360, height: 740 });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    reportMeasure(
      testInfo,
      'reads',
      `${screen.who} ${screen.path}: ${onOpen} on opening, ${whileOpen} in ${OBSERVATION_MS / 1000} s open, ${whileHidden} hidden, ${onReturn} on return; overflow at 360 px: ${overflow}`,
    );
    expect(onOpen).toBeLessThanOrEqual(screen.opens);
    expect(whileOpen, 'a quiet listener reads nothing').toBe(0);
    expect(whileHidden, 'a hidden tab reads nothing').toBe(0);
    expect(overflow, 'sideways scroll at 360 px').toBeLessThanOrEqual(0);
    expect(problems, 'console errors').toEqual([]);
  });
}
