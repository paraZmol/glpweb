import { expect, type Page } from '@playwright/test';
import { SEED_ORDER_IDS } from '../../seed/data';
import { type Actors, PHONE, runOncePerActorDevices, test } from '../support/actors';
import { ORDER_BUTTON, orderIdOf, sendOrder, signInNewCustomer } from '../support/customer-order';
import { readDocument, uniqueTag } from '../support/emulator-admin';
import { countFirestoreReads, untilListening } from '../support/firestore-reads';
import { NORTE, NORTE_PATH } from '../support/order-fixtures';
import { freezeScreen, lookAway } from '../support/tab-visibility';
import { createTestDriver, signInStaff, staffActions } from '../support/staff-actions';

test.skip(
  process.env.E2E_EMULATORS !== 'true' || process.env.E2E_ORDERS === 'closed',
  'Needs the seeded emulators with ordering open: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();
// Several people, each loading the app cold.
test.slow();

// PLAN 4.2-4.6 with several people at once (testing-strategy §3, flows 1, 3 and 5-6). The
// screens of the office and of the driver do not exist yet (4.4, 4.5): they act through the
// repositories of their screens (`tests/e2e/support/staff-actions.ts`), each in the page of its
// own session. The customer uses the real screens and reads the answer by itself, with no tap (the
// follow-up is live while the order is not over).

const ORDER_PATH = (id: string) => `distributors/${NORTE.id}/orders/${id}`;
const headline = (page: Page, text: string) => page.getByRole('heading', { level: 1, name: text });
const cancelButton = (page: Page) => page.getByRole('button', { name: 'Cancelar pedido' });
const TOTAL_CENTS = 4800;

/** A customer with its order sent, a driver on an approved shift and the dispatcher of Norte. */
async function cast(actors: Actors, testInfo: Parameters<typeof uniqueTag>[0]) {
  const customer = await actors.open(PHONE);
  const customerReads = await countFirestoreReads(customer.page);
  const account = await signInNewCustomer(customer.page, testInfo);
  const driver = await actors.open(PHONE);
  const { account: driverAccount, shiftId } = await createTestDriver(uniqueTag(testInfo));
  await signInStaff(driver.page, driverAccount);
  const office = await actors.openSeed('dispatcherA');
  const orderId = await sendOrder(customer.page);
  // The follow-up shows the order from its own copy first. The emulator can lose a change written
  // while that listener is still opening (2026-12-23), so the others act once it is up to date.
  await untilListening(customerReads, `/orders/${orderId}`);
  return {
    orderId,
    customerPage: customer.page,
    customerUid: account.uid,
    driverPage: driver.page,
    driverUid: driverAccount.uid,
    shiftId,
    driver: staffActions(driver.page, { uid: driverAccount.uid, role: 'driver' }),
    office: staffActions(office.page, { uid: office.user.uid, role: 'dispatcher' }),
    officeUid: office.user.uid,
    errors: [customer.errors, driver.errors, office.errors],
  };
}

test('the customer follows the order from sent to rated while the driver works it', async ({
  actors,
}, testInfo) => {
  // PLAN 4.2 + 4.5, testing-strategy §3 flow 1
  const world = await cast(actors, testInfo);
  const { orderId, customerPage: page } = world;

  expect((await world.driver.pending()).ok).toBe(true);
  expect(await world.driver.accept(orderId)).toEqual({ ok: true, value: null });

  // The customer's screen follows the order by itself, with nothing tapped.
  await expect(headline(page, 'Un repartidor tiene tu pedido')).toBeVisible();
  await expect(cancelButton(page)).toHaveCount(0);
  await expect(
    page.getByText(/^Tu pedido ya tiene repartidor\. Para cancelarlo, llama a/),
  ).toBeVisible();

  // The driver sees the contact of the order while it is theirs.
  const contact = await world.driver.contact(orderId);
  expect(contact).toMatchObject({ ok: true, value: { customerUid: world.customerUid } });

  expect(await world.driver.start(orderId)).toMatchObject({ ok: true });
  await expect(headline(page, 'Tu pedido va en camino')).toBeVisible();

  expect(await world.driver.arrive(orderId)).toMatchObject({ ok: true });
  await expect(headline(page, 'Tu repartidor llegó')).toBeVisible();

  expect(await world.driver.deliver(orderId, TOTAL_CENTS)).toMatchObject({ ok: true });
  await expect(headline(page, 'Entregado')).toBeVisible();
  await expect(page.getByText('¿Cómo te trató la persona que te llevó el gas?')).toBeVisible();
  await page.getByRole('radio', { name: '5 estrellas' }).click();
  await page.getByRole('button', { name: 'Enviar calificación' }).click();
  await expect(page.getByText('Gracias por calificar.').first()).toBeVisible();

  // The office sees it closed, and the database says what the screens say.
  expect(await world.office.order(orderId)).toMatchObject({
    ok: true,
    value: { status: 'delivered', driverUid: world.driverUid },
  });
  expect(await readDocument(ORDER_PATH(orderId))).toMatchObject({
    status: 'delivered',
    driverUid: world.driverUid,
    shiftId: world.shiftId,
    payment: { method: 'cash', amountCents: TOTAL_CENTS },
  });
  // The rating of the delivery lives apart, naming the driver (user, 2026-12-13).
  expect(await readDocument(`distributors/${NORTE.id}/ratings/${orderId}`)).toMatchObject({
    customerUid: world.customerUid,
    driverUid: world.driverUid,
    score: 5,
  });
  const log = await world.office.history(orderId);
  expect(log.ok && (log.value as { to: string }[]).map((entry) => entry.to)).toEqual([
    'pending',
    'assigned',
    'onTheWay',
    'arrived',
    'delivered',
  ]);
  // liveOrders keeps naming the last order; it is alive only while that order is not over.
  expect(
    await readDocument(`distributors/${NORTE.id}/liveOrders/${world.customerUid}`),
  ).toMatchObject({ orderId });
  // The driver stops seeing the contact once it delivered.
  expect(await world.driver.contact(orderId)).toMatchObject({ ok: false, kind: 'denied' });
  expect(world.errors.flat()).toEqual([]);
});

test('two drivers accept the same order at once: one wins, the other is told, nothing is left half done', async ({
  actors,
}, testInfo) => {
  // PLAN 4.5, testing-strategy §3 flow 3
  const world = await cast(actors, testInfo);
  const { orderId } = world;
  const second = await actors.open(PHONE);
  const { account: other, shiftId: otherShift } = await createTestDriver(uniqueTag(testInfo));
  await signInStaff(second.page, other);
  const rival = staffActions(second.page, { uid: other.uid, role: 'driver' });

  const [mine, theirs] = await Promise.all([world.driver.accept(orderId), rival.accept(orderId)]);

  const answers = [mine, theirs];
  expect(answers.filter((answer) => answer.ok)).toHaveLength(1);
  expect(answers.filter((answer) => !answer.ok)).toEqual([{ ok: false, kind: 'alreadyTaken' }]);
  const [winnerUid, winnerShift, loserShift] = mine.ok
    ? [world.driverUid, world.shiftId, otherShift]
    : [other.uid, otherShift, world.shiftId];
  testInfo.annotations.push({ type: 'winner', description: mine.ok ? 'first' : 'second' });

  const order = await readDocument(ORDER_PATH(orderId));
  expect(order).toMatchObject({ status: 'assigned', driverUid: winnerUid, shiftId: winnerShift });
  expect(await readDocument(`distributors/${NORTE.id}/shifts/${winnerShift}`)).toMatchObject({
    currentOrderId: orderId,
  });
  expect(await readDocument(`distributors/${NORTE.id}/shifts/${loserShift}`)).toMatchObject({
    currentOrderId: null,
  });
  const log = await world.office.history(orderId);
  expect(log.ok && (log.value as { to: string }[]).map((entry) => entry.to)).toEqual([
    'pending',
    'assigned',
  ]);
  // Only the winner reads the contact; the loser neither the contact nor the order.
  const [winner, loser] = mine.ok ? [world.driver, rival] : [rival, world.driver];
  expect(await winner.contact(orderId)).toMatchObject({ ok: true });
  expect(await loser.contact(orderId)).toMatchObject({ ok: false, kind: 'denied' });
  expect(await loser.order(orderId)).toMatchObject({ ok: false, kind: 'denied' });
  expect(await loser.pending()).toMatchObject({ ok: true });
  // The customer sees one driver.
  await expect(headline(world.customerPage, 'Un repartidor tiene tu pedido')).toBeVisible();
  expect([...world.errors.flat(), ...second.errors]).toEqual([]);
});

test('the customer cancels while a driver accepts at the same instant: exactly one wins and the screen tells the truth', async ({
  actors,
}, testInfo) => {
  // PLAN 4.2 + 4.5, user decision 2026-10-16 (the customer cancels only while nobody has it)
  const world = await cast(actors, testInfo);
  const { orderId, customerPage: page } = world;
  // The tab lags behind (it is in the background): what it shows is what it last saw.
  await freezeScreen(page);
  await expect(cancelButton(page)).toBeVisible();
  await lookAway(page, 'hidden');

  await cancelButton(page).click();
  const confirm = page
    .getByRole('group', { name: '¿Cancelar este pedido? No tiene costo.' })
    .getByRole('button', { name: 'Cancelar pedido' });
  await expect(confirm).toBeVisible();

  const [, accepted] = await Promise.all([confirm.click(), world.driver.accept(orderId)]);
  // The person comes back to the tab: it reads the truth.
  await lookAway(page, 'visible');

  const stored = await readDocument(ORDER_PATH(orderId));
  const liveOrder = await readDocument(`distributors/${NORTE.id}/liveOrders/${world.customerUid}`);
  const shift = await readDocument(`distributors/${NORTE.id}/shifts/${world.shiftId}`);
  const log = await world.office.history(orderId);
  const steps = log.ok ? (log.value as { to: string }[]).map((entry) => entry.to) : [];
  if (accepted.ok) {
    testInfo.annotations.push({ type: 'winner', description: 'driver' });
    expect(stored).toMatchObject({ status: 'assigned', driverUid: world.driverUid });
    expect(liveOrder).toMatchObject({ orderId });
    expect(shift).toMatchObject({ currentOrderId: orderId });
    expect(steps).toEqual(['pending', 'assigned']);
    // The customer's attempt did nothing and the screen now says someone has the order.
    await expect(headline(page, 'Un repartidor tiene tu pedido')).toBeVisible();
    await expect(cancelButton(page)).toHaveCount(0);
    await page.goto(`/pedidos?d=${NORTE.slug}`);
    await expect(page.getByRole('heading', { name: 'Tu pedido en curso' })).toBeVisible();
  } else {
    testInfo.annotations.push({ type: 'winner', description: 'customer' });
    expect(accepted).toEqual({ ok: false, kind: 'alreadyTaken' });
    expect(stored).toMatchObject({
      status: 'cancelled',
      driverUid: null,
      cancellation: { reason: 'customerRequest' },
    });
    // The pointer names the cancelled order: it blocks nothing (checked by ordering again below).
    expect(liveOrder).toMatchObject({ orderId });
    expect(shift).toMatchObject({ currentOrderId: null });
    expect(steps).toEqual(['pending', 'cancelled']);
    await expect(headline(page, 'Pedido cancelado')).toBeVisible();
    await expect(page.getByText('Cancelaste tu pedido.').first()).toBeVisible();
    // Free again: it can order the same.
    await sendOrder(page);
    expect(orderIdOf(page)).not.toBe(orderId);
  }
  expect(world.errors.flat()).toEqual([]);
});

test('the office cancels an assigned order with a reason and a note: the customer reads both, the driver loses the contact and is free', async ({
  actors,
}, testInfo) => {
  // PLAN 4.3-4.5, user decision 2026-11-22 (d): the driver sees the contact only while the order is theirs
  const world = await cast(actors, testInfo);
  const { orderId, customerPage: page } = world;
  expect(await world.driver.accept(orderId)).toMatchObject({ ok: true });
  expect(await world.driver.contact(orderId)).toMatchObject({ ok: true });

  expect(await world.office.cancel(orderId, 'assigned', 'other', 'Cerramos por hoy')).toMatchObject(
    { ok: true },
  );

  await expect(headline(page, 'Pedido cancelado')).toBeVisible();
  await expect(
    page.getByText('Gas Demo Norte canceló tu pedido. Motivo: Otro motivo: Cerramos por hoy'),
  ).toBeVisible();
  expect(await world.driver.contact(orderId)).toMatchObject({ ok: false, kind: 'denied' });
  // The order itself holds no personal data and stays readable to the driver that carried it.
  expect(await world.driver.order(orderId)).toMatchObject({
    ok: true,
    value: { status: 'cancelled' },
  });
  expect(await readDocument(ORDER_PATH(orderId))).toMatchObject({
    status: 'cancelled',
    cancellation: { reason: 'other' },
  });
  // The note lives in the log, not in the order.
  expect(JSON.stringify(await readDocument(ORDER_PATH(orderId)))).not.toContain('Cerramos');
  const log = await readDocument(
    `${ORDER_PATH(orderId)}/history/${(await readDocument(ORDER_PATH(orderId)))?.lastEntryId}`,
  );
  expect(log).toMatchObject({ to: 'cancelled', note: 'Cerramos por hoy', byRole: 'dispatcher' });

  // The driver is free: another customer's order can be accepted.
  const other = await actors.open(PHONE);
  await signInNewCustomer(other.page, testInfo);
  const next = await sendOrder(other.page);
  expect(await world.driver.accept(next)).toMatchObject({ ok: true });
  expect(await readDocument(ORDER_PATH(next))).toMatchObject({ driverUid: world.driverUid });
  // And the customer may order again.
  await sendOrder(page);
  expect(orderIdOf(page)).not.toBe(orderId);
  expect([...world.errors.flat(), ...other.errors]).toEqual([]);
});

test('an order in progress blocks another one until it is delivered or cancelled', async ({
  actors,
}, testInfo) => {
  // PLAN 4.2/4.3, glp-domain invariant of liveOrders
  const world = await cast(actors, testInfo);
  const { orderId, customerPage: page } = world;
  const refused =
    'Ya tienes un pedido en curso con Gas Demo Norte. Podrás hacer otro cuando se entregue o se cancele.';
  const tryAnother = async () => {
    await page.goto(`${NORTE_PATH}/pedir?c=p00-refill-2`);
    await page.getByRole('button', { name: ORDER_BUTTON, exact: true }).click();
  };
  const live = () => readDocument(`distributors/${NORTE.id}/liveOrders/${world.customerUid}`);

  expect(await world.driver.accept(orderId)).toMatchObject({ ok: true });
  await tryAnother();
  await expect(page.getByText(refused)).toBeVisible();
  expect(await live()).toMatchObject({ orderId });

  await world.driver.start(orderId);
  await world.driver.arrive(orderId);
  await tryAnother();
  await expect(page.getByText(refused)).toBeVisible();
  expect(await live()).toMatchObject({ orderId });

  await world.driver.deliver(orderId, TOTAL_CENTS);
  const second = await sendOrder(page, 'p00-refill-2');
  expect(second).not.toBe(orderId);
  expect(await live()).toMatchObject({ orderId: second });

  expect(await world.office.cancel(second, 'pending', 'duplicate')).toMatchObject({ ok: true });
  const third = await sendOrder(page);
  expect(await live()).toMatchObject({ orderId: third });

  await page.goto(`/pedidos?d=${NORTE.slug}`);
  await expect(page.getByRole('heading', { name: 'Tu pedido en curso' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Pedidos anteriores' })).toBeVisible();
  await expect(page.getByRole('article')).toHaveCount(3);
  expect(world.errors.flat()).toEqual([]);
});

test('nobody of Sur sees an order, its contact or its log in Norte, on screen or through the repository', async ({
  actors,
}, testInfo) => {
  // PLAN 4.3, testing-strategy §3 flow 5
  const world = await cast(actors, testInfo);
  const { orderId } = world;
  const url = `/pedidos/${orderId}?d=${NORTE.slug}`;

  const foreign = await actors.open(PHONE);
  await signInNewCustomer(foreign.page, testInfo);
  const southOwner = await actors.openSeed('ownerB');
  const southDriver = await actors.openSeed('driverB');
  const north = await actors.openSeed('ownerA');
  const staff = [
    [southOwner, 'owner'],
    [southDriver, 'driver'],
  ] as const;

  // On screen: the same answer as for an order that does not exist.
  for (const page of [foreign.page, southOwner.page, southDriver.page]) {
    await page.goto(url);
    await expect(page.getByRole('heading', { name: 'No encontramos este pedido.' })).toBeVisible();
    await expect(page.getByText('Cancelar pedido')).toHaveCount(0);
  }
  await foreign.page.goto(`/pedidos?d=${NORTE.slug}`);
  await expect(foreign.page.getByRole('article')).toHaveCount(0);

  // Through the repository: nothing is read and nothing is written.
  for (const [person, role] of staff) {
    const them = staffActions(person.page, { uid: person.user.uid, role }, NORTE.id);
    expect(await them.order(orderId)).toMatchObject({ ok: false, kind: 'denied' });
    expect(await them.contact(orderId)).toMatchObject({ ok: false, kind: 'denied' });
    expect(await them.history(orderId)).toMatchObject({ ok: false, kind: 'denied' });
    expect(await them.pending()).toMatchObject({ ok: false, kind: 'denied' });
    expect(await them.cancel(orderId, 'pending', 'duplicate')).toMatchObject({ ok: false });
    expect(await them.assign(orderId, person.user.uid)).toMatchObject({ ok: false });
  }
  // The other way round: Norte cannot touch the seeded order of the customer in Sur.
  const toSur = staffActions(north.page, { uid: north.user.uid, role: 'owner' }, 'seed-dist-b');
  expect(await toSur.order(SEED_ORDER_IDS.pendingB)).toMatchObject({ ok: false, kind: 'denied' });
  expect(await toSur.contact(SEED_ORDER_IDS.pendingB)).toMatchObject({ ok: false, kind: 'denied' });

  // Nothing changed in Norte.
  expect(await readDocument(ORDER_PATH(orderId))).toMatchObject({
    status: 'pending',
    driverUid: null,
  });
  expect(
    await readDocument(`distributors/seed-dist-b/orders/${SEED_ORDER_IDS.pendingB}`),
  ).toMatchObject({
    status: 'pending',
  });
  expect(await world.office.order(orderId)).toMatchObject({ ok: true });
  expect(world.errors.flat()).toEqual([]);
});

test('the customer cancelled first: the driver who still sees it pending is told it is gone and nothing is written', async ({
  actors,
}, testInfo) => {
  // PLAN 4.5, the side of the race the simultaneous test never gets (the screen is slower than the SDK)
  const world = await cast(actors, testInfo);
  const { orderId, customerPage: page } = world;
  expect(await world.driver.pending()).toMatchObject({ ok: true });

  await cancelButton(page).click();
  await page
    .getByRole('group', { name: '¿Cancelar este pedido? No tiene costo.' })
    .getByRole('button', { name: 'Cancelar pedido' })
    .click();
  await expect(headline(page, 'Pedido cancelado')).toBeVisible();

  expect(await world.driver.accept(orderId)).toEqual({ ok: false, kind: 'alreadyTaken' });
  expect(await readDocument(ORDER_PATH(orderId))).toMatchObject({
    status: 'cancelled',
    driverUid: null,
    shiftId: null,
    cancellation: { reason: 'customerRequest' },
  });
  expect(await readDocument(`distributors/${NORTE.id}/shifts/${world.shiftId}`)).toMatchObject({
    currentOrderId: null,
  });
  const log = await world.office.history(orderId);
  expect(log.ok && (log.value as { to: string }[]).map((entry) => entry.to)).toEqual([
    'pending',
    'cancelled',
  ]);
  expect(world.errors.flat()).toEqual([]);
});

test('the driver accepted first: the customer, still looking at a pending order, cancels and is told the truth', async ({
  actors,
}, testInfo) => {
  // PLAN 4.2/4.6: a screen that lags (tab in the background) can show a stale button
  const world = await cast(actors, testInfo);
  const { orderId, customerPage: page } = world;
  await freezeScreen(page);
  await expect(cancelButton(page)).toBeVisible();
  await lookAway(page, 'hidden');

  expect(await world.driver.accept(orderId)).toMatchObject({ ok: true });
  await cancelButton(page).click();
  await page
    .getByRole('group', { name: '¿Cancelar este pedido? No tiene costo.' })
    .getByRole('button', { name: 'Cancelar pedido' })
    .click();
  await lookAway(page, 'visible');

  await expect(headline(page, 'Un repartidor tiene tu pedido')).toBeVisible();
  await expect(page.getByText(/^Tu pedido ya tiene repartidor\./)).toBeVisible();
  expect(await readDocument(ORDER_PATH(orderId))).toMatchObject({
    status: 'assigned',
    driverUid: world.driverUid,
  });
  expect(world.errors.flat()).toEqual([]);
});
