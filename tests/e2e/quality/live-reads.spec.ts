// Quality (testing-strategy §7, CLAUDE.md "free quota"): the live screens of phase 4 (the board
// and the shifts of the central, the driver's home with its waiting shift or its order in hand,
// the customer following an order). For each one, in a cold context: documents read on opening,
// documents read while it stays open (a listener must be quiet), documents read while the tab is
// hidden (none: the listener is closed) and on coming back; also the console stays clean and
// nothing scrolls sideways at 360 px. It runs once, under the desktop project.
// Every screen is measured on a distributor of its own: in a seeded one, what another spec
// writes meanwhile reaches the listener as a read of this page.
import { expect, type TestInfo, test as base } from '@playwright/test';
import { reportMeasure } from '../support/measure';
import { type Actor, type Actors, PHONE, runOncePerActorDevices, test } from '../support/actors';
import { countFirestoreReads } from '../support/firestore-reads';
import {
  approveShiftOf,
  customerOf,
  ownShop,
  requestShiftOf,
  sendOrderTo,
  staffOf,
} from '../support/own-shop-orders';
import type { OwnDistributor } from '../support/own-distributor';
import { stubMapServices } from '../support/order-fixtures';
import { signInAs } from '../support/sign-in';
import { staffActions } from '../support/staff-actions';
import { lookAway, makeLookable } from '../support/tab-visibility';

void base;
test.skip(
  process.env.E2E_EMULATORS !== 'true' || process.env.E2E_ORDERS === 'closed',
  'Needs the seeded emulators with ordering open: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();
// About 16 s of each test is watching that nothing is read (the windows below), and each one
// first sets up a shop of its own: 30 s was not enough with four workers in CI.
test.slow();

/** Windows of observation (nothing is waited for: what they show is that nothing arrives). */
const OBSERVATION_MS = 8_000;
const HIDDEN_MS = 3_000;

/** A screen ready to be measured: the signed-in device and the address to open cold. */
interface Opened {
  actor: Actor;
  path: string;
}

/** A shop with one driver out and one order waiting; `customer` is the device that sent it. */
async function shopWithOrder(actors: Actors, testInfo: TestInfo) {
  const shop = await ownShop(testInfo);
  await approveShiftOf(shop, 'uno');
  const { actor: customer, account } = await customerOf(actors, shop, testInfo);
  const orderId = await sendOrderTo(customer.page, shop);
  return { shop, account, orderId };
}

const office = (path: string) => async (actors: Actors, testInfo: TestInfo) => {
  const { shop } = await shopWithOrder(actors, testInfo);
  return { actor: await staffOf(actors, shop, 'central', '/central'), path };
};

async function waitingDriver(actors: Actors, testInfo: TestInfo): Promise<Opened> {
  const shop = await ownShop(testInfo);
  await requestShiftOf(shop, 'uno');
  return { actor: await staffOf(actors, shop, 'uno', '/reparto'), path: '/reparto/jornada' };
}

/** The driver takes the order on another device, then opens its home on a cold one. */
async function carryingDriver(actors: Actors, testInfo: TestInfo): Promise<Opened> {
  const { shop, orderId } = await shopWithOrder(actors, testInfo);
  await takeOrder(actors, shop, orderId);
  return { actor: await staffOf(actors, shop, 'uno', '/reparto'), path: '/reparto' };
}

async function takeOrder(actors: Actors, shop: OwnDistributor, orderId: string) {
  const { page } = await staffOf(actors, shop, 'uno', '/reparto');
  const who = { uid: shop.person('uno').uid, role: 'driver' } as const;
  expect(await staffActions(page, who, shop.id).accept(orderId)).toMatchObject({ ok: true });
  await page.close();
}

/** The customer follows the order on a second, cold phone. */
async function followingCustomer(actors: Actors, testInfo: TestInfo): Promise<Opened> {
  const { shop, account, orderId } = await shopWithOrder(actors, testInfo);
  const actor = await actors.open(PHONE);
  await stubMapServices(actor.page);
  await signInAs(actor.page, account, '/inicio');
  return { actor, path: `/pedidos/${orderId}?d=${shop.slug}` };
}

/**
 * `opens`: most documents a cold opening may bring (the account's own documents and the screen's
 * queries, which are limited in src/data; rules reads are not documents of the page).
 * `last`: what closes the opening, as how many times a document must have arrived: the shift
 * is read once and then listened to, and the contact of an order is asked after its order. A
 * quiet moment alone can fall before them, and they would then count as reads while open.
 */
const SHIFT_LISTENED = { document: /\/shifts\/[^/]+$/, times: 2 };
const CONTACT_READ = { document: /\/orderContacts\/[^/]+$/, times: 1 };

const SCREENS: readonly {
  name: string;
  open: (actors: Actors, testInfo: TestInfo) => Promise<Opened>;
  ready: string | RegExp;
  opens: number;
  last?: readonly { document: RegExp; times: number }[];
}[] = [
  // The two lists of the office grow with every order and shift of the distributor.
  {
    name: 'office /central/pedidos',
    open: office('/central/pedidos'),
    ready: 'Por asignar',
    opens: 14,
    last: [CONTACT_READ],
  },
  {
    name: 'office /central/jornadas',
    open: office('/central/jornadas'),
    ready: 'Por aprobar',
    opens: 14,
  },
  {
    name: 'driver waiting /reparto/jornada',
    open: waitingDriver,
    ready: 'Esperando que la central apruebe tu salida.',
    opens: 12,
    last: [SHIFT_LISTENED],
  },
  {
    name: 'driver carrying /reparto',
    open: carryingDriver,
    ready: /^Pedido · /,
    opens: 12,
    last: [SHIFT_LISTENED, CONTACT_READ],
  },
  {
    name: 'customer /pedidos/:id',
    open: followingCustomer,
    ready: 'Esperando repartidor.',
    opens: 8,
    last: [CONTACT_READ],
  },
];

for (const screen of SCREENS) {
  test(`${screen.name}: reads, quiet when hidden, clean console, no sideways scroll`, async ({
    actors,
  }, testInfo) => {
    const { actor, path } = await screen.open(actors, testInfo);
    const { page } = actor;
    const problems: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') problems.push(message.text());
    });
    await makeLookable(page);
    const reads = await countFirestoreReads(page);
    await page.goto(path);
    await expect(page.getByText(screen.ready).first()).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: /^Cargando/ })).toHaveCount(0);
    await expect.poll(() => reads.unansweredQueries()).toBe(0);
    for (const { document, times } of screen.last ?? []) {
      await expect
        .poll(async () => (await reads.documentNames()).filter((n) => document.test(n)).length)
        .toBeGreaterThanOrEqual(times);
    }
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
      `${screen.name}: ${onOpen} on opening, ${whileOpen} in ${OBSERVATION_MS / 1000} s open, ${whileHidden} hidden, ${onReturn} on return; overflow at 360 px: ${overflow}`,
    );
    const arrivals = await reads.documentArrivals();
    const opened = (await reads.documentNames()).slice(0, onOpen);
    // What arrived in one of the windows, for the message of its budget.
    const arrived = (from: number, count: number) => arrivals.slice(from, from + count).join('; ');
    expect(
      onOpen,
      `read on opening, over ${await reads.listenRequests()} streams: ${opened.join(', ')}`,
    ).toBeLessThanOrEqual(screen.opens);
    expect(whileOpen, `a quiet listener reads nothing: ${arrived(onOpen, whileOpen)}`).toBe(0);
    expect(
      whileHidden,
      `a hidden tab reads nothing: ${arrived(onOpen + whileOpen, whileHidden)}`,
    ).toBe(0);
    expect(overflow, 'sideways scroll at 360 px').toBeLessThanOrEqual(0);
    expect(problems, 'console errors').toEqual([]);
  });
}
