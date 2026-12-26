// Field conditions of "focus in plain view" (PLAN 4.5, 4.9, 3.2): a modest phone with a slow
// processor, the number pad open, a bad road and a thumb on the glass. What the screen brings
// into view by itself must neither jump nor leave a control under a pinned bar; `/unirme` comes
// back by itself with the signal. EVERYTHING HERE IS INVENTED.
import { expect, type Locator, type Page, type TestInfo } from '@playwright/test';
import { SEED_DISTRIBUTORS, SEED_USERS } from '../../seed/data';
import { backdateArrivalAsAdmin } from '../../support/emulator';
import { type Actors, PHONE, runOncePerActorDevices, test } from '../support/actors';
import {
  createTestAccount,
  patchDocument,
  readDocument,
  uniqueAutoId,
  uniqueTag,
  writeDocument,
} from '../support/emulator-admin';
import { isInPlainView } from '../support/in-plain-view';
import { carrying, orderPath, pendingCards } from '../support/own-shop-orders';
import { signInAs } from '../support/sign-in';
import { lookAway } from '../support/tab-visibility';
import {
  loseSignalOnNextWrite,
  OFFLINE_NOW,
  restoreSignal,
  slowThreeG,
  streetScene,
} from './street';

test.skip(
  process.env.E2E_EMULATORS !== 'true' || process.env.E2E_ORDERS === 'closed',
  'Needs the seeded emulators with ordering open: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();
test.slow();

const SCREENS = [
  { width: 360, height: 640 },
  { width: 390, height: 844 },
] as const;
const DOOR = 'Estoy en la puerta: guardar este punto';
const HOUR_MS = 3_600_000;

const scrollY = (page: Page) => page.evaluate(() => Math.round(window.scrollY));
const topOf = (control: Locator) =>
  control.evaluate((node) => Math.round(node.getBoundingClientRect().top));
const STILL_FRAMES = 10;

/**
 * Waits until nothing moves: the same scroll, page height, focused control and pinned bar over
 * several frames in a row, so a smooth scroll has ended. It says nothing about what is still to
 * arrive: first wait for what the screen shows of whatever moves it.
 */
async function settle(page: Page) {
  const isStill = () =>
    page.evaluate(
      (frames) =>
        new Promise<boolean>((resolve) => {
          const look = () =>
            [
              window.scrollY,
              window.innerHeight,
              document.body.scrollHeight,
              document.activeElement?.getBoundingClientRect().top,
              document.documentElement.style.getPropertyValue('--pinned-bar-height'),
            ].join();
          const first = look();
          let left = frames;
          const next = () => {
            if (look() !== first) return resolve(false);
            left -= 1;
            if (left === 0) return resolve(true);
            requestAnimationFrame(next);
          };
          requestAnimationFrame(next);
        }),
      STILL_FRAMES,
    );
  await expect.poll(isStill, { timeout: 10_000 }).toBe(true);
}

/** Whether "Entregado" is pinned over the bottom bar, its height kept free. */
async function expectPinnedBar(page: Page, isPinned: boolean) {
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.style.getPropertyValue('--pinned-bar-height') !== '',
      ),
    )
    .toBe(isPinned);
}

/** A driver at the door of a phone order whose phone has a card (so the door button shows). */
async function atTheDoor(
  actors: Actors,
  testInfo: TestInfo,
  screen: { width: number; height: number },
  { yapePlinPhone = '900000055' }: { yapePlinPhone?: string } = {},
) {
  const scene = await streetScene(actors, testInfo, { yapePlinPhone });
  const { shop, orderId, driver } = scene;
  const contact = await readDocument(`distributors/${shop.id}/orderContacts/${orderId}`);
  const phone = contact?.customerPhone as string;
  const good = { lat: shop.plant.latitude, lng: shop.plant.longitude };
  const now = new Date();
  await patchDocument(orderPath(shop, orderId), { origin: 'phone' });
  await writeDocument(`distributors/${shop.id}/customers/${phone}`, {
    phone,
    name: 'Z. Puerta',
    addressLine: 'Av. Ficha 3',
    reference: null,
    point: good,
    pointBy: shop.founder.uid,
    pointAt: new Date(now.getTime() - HOUR_MS),
    updatedBy: shop.founder.uid,
    updatedAt: now,
    consentBy: shop.founder.uid,
    consentAt: now,
    lastOrderAt: now,
  });
  const { page } = driver;
  await page.setViewportSize(screen);
  await pendingCards(page)
    .first()
    .getByRole('button', { name: /^Aceptar/ })
    .click();
  await page.getByRole('button', { name: 'Voy en camino' }).click();
  await page.getByRole('button', { name: 'Llegué' }).click();
  await expect(carrying(page, 'Llegaste')).toBeVisible();
  await backdateArrivalAsAdmin(shop.id, orderId);
  await expect(page.getByRole('button', { name: DOOR })).toBeVisible();
  await settle(page);
  const controls = {
    cash: page.getByRole('radio', { name: 'Efectivo' }),
    justo: page.getByRole('button', { name: 'Justo' }),
    twoHundred: page.getByRole('button', { name: 'S/ 200.00' }),
    hundred: page.getByRole('button', { name: 'S/ 100.00' }),
    amount: page.getByRole('textbox', { name: '¿Con cuánto pagó?' }),
    deliver: page.getByRole('button', { name: /^Entregado/ }),
    door: page.getByRole('button', { name: DOOR }),
  };
  return { ...scene, page, controls };
}

/** The person scrolls by hand until the control is at `at` (fraction of the screen height). */
async function scrollTo(page: Page, control: Locator, at: number) {
  await control.evaluate((node, fraction) => {
    const box = node.getBoundingClientRect();
    window.scrollBy(0, box.top + box.height / 2 - window.innerHeight * fraction);
  }, at);
  await settle(page);
}

/** A thumb on the control, with none of Playwright's own scrolling. */
async function tap(page: Page, control: Locator) {
  const box = (await control.boundingBox())!;
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
}

/** Every stop of the Tab key inside the screen, forwards or backwards: the ones left covered. */
async function coveredStops(page: Page, key: 'Tab' | 'Shift+Tab', testInfo: TestInfo) {
  const covered = new Set<string>();
  const seen: string[] = [];
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.evaluate(
    (top) => window.scrollTo(0, top ? 0 : document.body.scrollHeight),
    key === 'Tab',
  );
  for (let step = 0; step < 40; step += 1) {
    await page.keyboard.press(key);
    await settle(page); // the browser scrolls, the pinned bar settles
    const name = await page.evaluate(() => {
      const node = document.activeElement as HTMLElement | null;
      if (!node || node === document.body) return null;
      const text = node.getAttribute('aria-label') || node.textContent || node.id;
      return `${node.tagName.toLowerCase()} ${text.replace(/\s+/g, ' ').trim().slice(0, 50)}`;
    });
    if (name === null) continue;
    if (seen.includes(name)) break;
    seen.push(name);
    const focused = page.locator(':focus');
    // A disabled button lets the pointer through (`pointer-events: none`): without this it would
    // read as covered by its own box.
    await focused.evaluate((node) => ((node as HTMLElement).style.pointerEvents = 'auto'));
    if (!(await isInPlainView(focused))) {
      covered.add(name);
      await page.screenshot({ path: testInfo.outputPath(`covered-${key}-${seen.length}.png`) });
    }
    await focused.evaluate((node) => ((node as HTMLElement).style.pointerEvents = ''));
  }
  return { covered: [...covered], seen };
}

for (const screen of SCREENS) {
  const size = `${screen.width}x${screen.height}`;

  // The small phone walks every state; the common one only the first (same defect, a minute each).
  const states = ['cash', 'yape', 'refused GPS', 'doubtful GPS', 'offline'] as const;
  for (const state of screen.width === 360 ? states : states.slice(0, 1)) {
    test(`no control reached with the keyboard stays covered at ${size}: ${state}`, async ({
      actors,
    }, testInfo) => {
      const { page, controls, driver } = await atTheDoor(actors, testInfo, screen);
      if (state === 'yape') await page.getByRole('radio', { name: /Yape/ }).click();
      else await controls.cash.click();
      if (state === 'refused GPS') {
        await page.evaluate(() => {
          navigator.geolocation.getCurrentPosition = (_, fail) => fail?.({ code: 1 } as never);
        });
        await controls.door.click();
        await expect(page.getByRole('alert')).toBeVisible();
      }
      if (state === 'doubtful GPS') {
        await page.evaluate(() => {
          navigator.geolocation.getCurrentPosition = (found) =>
            found({
              coords: { latitude: -12, longitude: -77, accuracy: 65 },
              timestamp: Date.now(),
            } as never);
        });
        await controls.door.click();
        await expect(page.getByRole('button', { name: 'Volver a intentar' })).toBeVisible();
      }
      if (state === 'offline') {
        await driver.context.setOffline(true);
        await expect(page.getByText(OFFLINE_NOW)).toBeVisible();
      }
      // The toasts of the steps taken stop the keyboard too, stacked one over another, and leave
      // by themselves: what is walked here is the screen and its bars, once they are gone.
      await expect(page.locator('[data-sonner-toast]')).toHaveCount(0);
      await settle(page);
      // The reason line and "Entregado", pinned over the bottom bar, used to hide what Tab brought
      // in from below, and the offline strip "Saltar al contenido" (field-tester 2026-12-25).
      for (const key of ['Tab', 'Shift+Tab'] as const) {
        const { covered, seen } = await coveredStops(page, key, testInfo);
        expect.soft(seen.length, `${key} walked the screen`).toBeGreaterThan(3);
        expect.soft(covered, `${key} leaves covered`).toEqual([]);
      }
    });
  }

  test(`tapping the payment controls never moves the page at ${size}`, async ({
    actors,
  }, testInfo) => {
    const { page, controls } = await atTheDoor(actors, testInfo, screen);
    await controls.cash.click();
    await expect(controls.justo).toBeVisible();
    await settle(page);
    const jumps: string[] = [];
    for (const name of ['cash', 'justo', 'twoHundred', 'hundred', 'amount'] as const) {
      // In the middle of the screen, then as low as a finger can still see it whole.
      for (const at of [0.45, 0.62]) {
        const control = controls[name];
        await scrollTo(page, control, at);
        if (!(await isInPlainView(control))) continue;
        const before = { y: await scrollY(page), top: await topOf(control) };
        await tap(page, control);
        await settle(page);
        const moved = {
          y: (await scrollY(page)) - before.y,
          top: (await topOf(control)) - before.top,
        };
        const isSeen = await isInPlainView(control);
        if (Math.abs(moved.top) > 2 || !isSeen) jumps.push(`${name}@${at}:${moved.top}:${isSeen}`);
        await control.evaluate((node) => (node as HTMLElement).blur());
        await expectPinnedBar(page, true); // it returns after the blur of the amount
        await settle(page);
      }
    }
    expect(jumps).toEqual([]);
  });

  test(`with the number pad open the amount and the change stay in view at ${size}`, async ({
    actors,
  }, testInfo) => {
    const { page, controls, driver } = await atTheDoor(actors, testInfo, screen);
    await controls.cash.click();
    const problems: string[] = [];
    // The pad takes the lower part of the screen (the browsers that shrink the page with it).
    for (const left of [Math.round(screen.height * 0.6), Math.round(screen.height * 0.5)]) {
      await scrollTo(page, controls.amount, 0.55);
      await tap(page, controls.amount);
      await page.setViewportSize({ width: screen.width, height: left });
      await expect.poll(() => page.evaluate(() => window.innerHeight)).toBe(left);
      await expectPinnedBar(page, false); // it follows the page while the amount is written
      await settle(page);
      await page.keyboard.press('ControlOrMeta+a');
      await page.keyboard.type('100', { delay: 80 });
      const change = page.getByText('Vuelto: S/ 50.00');
      await expect(change).toBeAttached();
      await settle(page);
      const isFieldSeen = await isInPlainView(controls.amount);
      const isChangeSeen = await isInPlainView(change);
      await page.screenshot({ path: testInfo.outputPath(`pad-${size}-${left}.png`) });
      if (!isFieldSeen) problems.push(`field hidden with ${left}px`);
      if (!isChangeSeen) problems.push(`change hidden with ${left}px`);
      await controls.amount.evaluate((node) => (node as HTMLElement).blur());
      await page.setViewportSize(screen);
      await expect.poll(() => page.evaluate(() => window.innerHeight)).toBe(screen.height);
      await expectPinnedBar(page, true);
      await settle(page);
    }
    await scrollTo(page, controls.deliver, 0.7);
    expect(await isInPlainView(controls.deliver)).toBe(true);
    expect(driver.errors).toEqual([]);
    // DEFECT (LOW): where the keyboard shrinks the page, the bottom bar covers "Vuelto".
    test.fail();
    expect(problems).toEqual([]);
  });

  test(`losing and recovering the signal while collecting does not move the screen at ${size}`, async ({
    actors,
  }, testInfo) => {
    const { page, controls, driver } = await atTheDoor(actors, testInfo, screen);
    await controls.cash.click();
    await controls.hundred.click();
    await settle(page);
    await scrollTo(page, controls.amount, 0.45);
    const before = { y: await scrollY(page), top: await topOf(controls.amount) };
    const shifts: string[] = [];
    for (const offline of [true, false, true, false]) {
      await driver.context.setOffline(offline);
      if (offline) await expect(controls.deliver).toBeDisabled();
      else await expect(controls.deliver).toBeEnabled();
      await settle(page);
      const top = await topOf(controls.amount);
      // The offline strip is 44 px: more than that is the page scrolling by itself.
      if (Math.abs(top - before.top) > 48) shifts.push(`offline=${offline}: ${top - before.top}`);
      await expect(controls.amount).toHaveValue('100.00');
      if (offline) await page.screenshot({ path: testInfo.outputPath(`offline-${size}.png`) });
    }
    expect(shifts).toEqual([]);
  });

  test(`what went wrong with the door point is brought above the pinned bar at ${size}`, async ({
    actors,
  }, testInfo) => {
    const { page, controls } = await atTheDoor(actors, testInfo, screen, { yapePlinPhone: '' });
    await page.evaluate(() => {
      navigator.geolocation.getCurrentPosition = (_, fail) => fail?.({ code: 1 } as never);
    });
    for (const at of [0.3, 0.62]) {
      await page.evaluate(() => window.scrollTo(0, 0));
      await scrollTo(page, controls.door, at);
      const isTappable = await isInPlainView(controls.door);
      if (isTappable) await tap(page, controls.door);
      else await controls.door.click();
      const alert = page.getByRole('alert').filter({ hasText: 'no dejó usar la ubicación' });
      await expect(alert).toBeVisible();
      await settle(page);
      await page.screenshot({ path: testInfo.outputPath(`door-${size}-${at}.png`) });
      await expect.poll(() => isInPlainView(alert)).toBe(true);
    }
  });
}

test('a GPS answer that fails late does not drag the screen away from the amount being typed', async ({
  actors,
}, testInfo) => {
  const screen = SCREENS[0];
  const { page, controls } = await atTheDoor(actors, testInfo, screen);
  await controls.cash.click();
  await page.evaluate(() => {
    navigator.geolocation.getCurrentPosition = (_, fail) => {
      (window as unknown as { gpsFail: () => void }).gpsFail = () => fail?.({ code: 3 } as never);
    };
  });
  await controls.door.click();
  await scrollTo(page, controls.amount, 0.45);
  await tap(page, controls.amount);
  await page.keyboard.type('50');
  await settle(page);
  const before = await topOf(controls.amount);
  await page.evaluate(() => (window as unknown as { gpsFail: () => void }).gpsFail());
  await expect(page.getByRole('alert')).toBeAttached();
  await settle(page);
  // Where the field sits on the glass: the problem enters above it and the browser's scroll
  // anchoring moves `scrollY` by its height to keep the field still, which is what the eye sees.
  const moved = (await topOf(controls.amount)) - before;
  await page.screenshot({ path: testInfo.outputPath('late-gps.png') });
  // It used to scroll the screen ~1,000 px away from the field (field-tester 2026-12-25).
  expect(Math.abs(moved)).toBeLessThanOrEqual(2);
  await expect(controls.amount).toBeFocused();
});

test('a doubtful GPS answer that arrives late does not take the keyboard from the amount', async ({
  actors,
}, testInfo) => {
  const { page, controls } = await atTheDoor(actors, testInfo, SCREENS[0]);
  await controls.cash.click();
  await page.evaluate(() => {
    navigator.geolocation.getCurrentPosition = (found) => {
      (window as unknown as { gpsFound: () => void }).gpsFound = () =>
        found({
          coords: { latitude: -12, longitude: -77, accuracy: 65 },
          timestamp: Date.now(),
        } as never);
    };
  });
  await controls.door.click();
  await scrollTo(page, controls.amount, 0.45);
  await tap(page, controls.amount);
  await page.keyboard.type('10');
  await settle(page);
  await page.evaluate(() => (window as unknown as { gpsFound: () => void }).gpsFound());
  await expect(page.getByRole('button', { name: 'Volver a intentar' })).toBeVisible();
  await settle(page);
  await page.keyboard.type('0');
  await page.screenshot({ path: testInfo.outputPath('late-doubtful.png') });
  // The late question used to take the focus (the pad closed, digits were lost) and scroll away.
  await expect(controls.amount).toBeFocused();
  await expect(controls.amount).toHaveValue('100');
});

test('on slow 3G a double tap on "Entregado" charges once and the screen says what it does', async ({
  actors,
}, testInfo) => {
  const { page, controls, driver, shop, orderId } = await atTheDoor(actors, testInfo, SCREENS[0]);
  await controls.cash.click();
  await controls.justo.click();
  await scrollTo(page, controls.deliver, 0.7);
  let commits = 0;
  page.on('request', (request) => {
    if (request.url().includes('documents:commit')) commits += 1;
  });
  const network = await slowThreeG(driver.context, page);
  const box = (await controls.deliver.boundingBox())!;
  const point = [box.x + box.width / 2, box.y + box.height / 2] as const;
  await page.touchscreen.tap(...point);
  await page.touchscreen.tap(...point);
  await expect(page.getByRole('button', { name: 'Guardando…' })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('slow-deliver.png') });
  await expect(page.getByText('No hay pedidos por tomar.')).toBeVisible({ timeout: 90_000 });
  await network.off();
  expect(await readDocument(orderPath(shop, orderId))).toMatchObject({ status: 'delivered' });
  expect(commits).toBe(1);
  expect(driver.errors).toEqual([]);
});

test('the signal cut right at "Entregado": what the screen says is in view, above the bars', async ({
  actors,
}, testInfo) => {
  const { page, controls, driver, shop, orderId } = await atTheDoor(actors, testInfo, SCREENS[0]);
  await controls.cash.click();
  await controls.justo.click();
  await scrollTo(page, controls.deliver, 0.7);
  await loseSignalOnNextWrite(driver.context);
  await tap(page, controls.deliver);
  const said = page.getByRole('alert').filter({ hasText: /conexión|internet/i });
  await expect(said).toBeVisible({ timeout: 60_000 });
  await settle(page);
  await page.screenshot({ path: testInfo.outputPath('cut-deliver.png') });
  const seenWithoutSignal = await isInPlainView(said);
  await restoreSignal(driver.context);
  await expect(controls.deliver).toBeEnabled();
  await settle(page);
  await page.screenshot({ path: testInfo.outputPath('cut-deliver-back.png') });
  const seenWithSignal = await isInPlainView(said);
  expect(await readDocument(orderPath(shop, orderId))).toMatchObject({ status: 'arrived' });
  await expect(controls.deliver).toBeEnabled();
  expect(driver.errors).toEqual([]);
  // The error used to sit right above "Entregado" in the page, under its pinned bar.
  expect([seenWithoutSignal, seenWithSignal]).toEqual([true, true]);
});

test('the signal cut as the door point is written: the screen says so in plain view', async ({
  actors,
}, testInfo) => {
  const { page, controls, driver, shop } = await atTheDoor(actors, testInfo, SCREENS[0]);
  await page.evaluate(
    ({ latitude, longitude }) => {
      navigator.geolocation.getCurrentPosition = (found) =>
        found({ coords: { latitude, longitude, accuracy: 10 }, timestamp: Date.now() } as never);
    },
    { latitude: shop.plant.latitude + 0.001, longitude: shop.plant.longitude },
  );
  await loseSignalOnNextWrite(driver.context);
  await scrollTo(page, controls.door, 0.45);
  await tap(page, controls.door);
  const said = page.getByRole('alert').filter({ hasText: /si se guardó/ });
  await expect(said).toBeVisible({ timeout: 60_000 });
  await settle(page);
  await page.screenshot({ path: testInfo.outputPath('cut-door.png') });
  await expect.poll(() => isInPlainView(said)).toBe(true);
  await restoreSignal(driver.context);
  await expect(controls.door).toBeEnabled();
  expect(driver.errors).toEqual([]);
});

test('leaving the tab and coming back while collecting keeps the screen where it was', async ({
  actors,
}, testInfo) => {
  const { page, controls, driver, shop, orderId } = await atTheDoor(actors, testInfo, SCREENS[0]);
  await controls.cash.click();
  await controls.hundred.click();
  await scrollTo(page, controls.amount, 0.45);
  // The running page is made lookable by hand: `makeLookable` only applies to later loads.
  await page.evaluate(() => {
    const look = window as unknown as { hornillaVisibility: string };
    look.hornillaVisibility = 'visible';
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => look.hornillaVisibility,
    });
  });
  // Where the field sits on the screen, not how far the page is scrolled: if a name wraps
  // differently, the browser's scroll anchoring moves the page to keep the field still.
  const before = await topOf(controls.amount);
  await lookAway(page, 'hidden');
  // Changed while away: seeing both on screen says the app
  // came back and read the order and its contact again.
  const contactPath = `distributors/${shop.id}/orderContacts/${orderId}`;
  const order = await readDocument(orderPath(shop, orderId));
  const contact = await readDocument(contactPath);
  const [line, ...others] = order!.lines as [{ name: string }, ...{ name: string }[]];
  const product = `${line.name.slice(0, -1)}Q`;
  const customerName = `${(contact!.customerName as string).slice(0, -1)}Q`;
  await patchDocument(orderPath(shop, orderId), {
    lines: [{ ...line, name: product }, ...others],
  });
  await patchDocument(contactPath, { customerName });
  await lookAway(page, 'visible');
  await expect(page.getByRole('list', { name: 'Productos del pedido' })).toContainText(product);
  await expect(page.getByRole('region', { name: 'Cliente' })).toContainText(customerName);
  await settle(page);
  expect(Math.abs((await topOf(controls.amount)) - before)).toBeLessThanOrEqual(2);
  expect(await isInPlainView(controls.amount)).toBe(true);
  await expect(controls.amount).toHaveValue('100.00');
  await expect(controls.deliver).toBeEnabled();
  expect(driver.errors).toEqual([]);
});

// --- /unirme ---

const { a: A } = SEED_DISTRIBUTORS;
const joinButton = (page: Page) => page.getByRole('button', { name: /^Unirme a / });
const lost = (page: Page) => page.getByRole('heading', { name: 'Sin conexión.' });

async function openInvite(): Promise<string> {
  const code = uniqueAutoId('Street');
  const now = new Date();
  await writeDocument(`distributors/${A.id}/invites/${code}`, {
    role: 'driver',
    email: null,
    distributorName: A.name,
    invitedByName: SEED_USERS.ownerA.displayName,
    status: 'pending',
    createdBy: A.members[0].user.uid,
    createdAt: now,
    updatedAt: now,
  });
  return `d=${A.id}&c=${code}`;
}

/** A person with a session on an invitation, then a second link opened without signal. */
async function withoutSignalOnALink(actors: Actors, testInfo: TestInfo) {
  const actor = await actors.open(PHONE);
  const { page, context } = actor;
  await page.setViewportSize(SCREENS[0]);
  await signInAs(page, await createTestAccount(uniqueTag(testInfo)), '/inicio');
  await page.goto(`/unirme#${await openInvite()}`);
  await expect(joinButton(page)).toBeVisible();
  const second = await openInvite();
  await context.setOffline(true);
  await page.evaluate((hash) => (window.location.hash = hash), second);
  await expect(lost(page)).toBeVisible({ timeout: 60_000 });
  return actor;
}

test('/unirme comes back by itself, also on slow 3G and after the signal flaps', async ({
  actors,
}, testInfo) => {
  const { page, context, errors } = await withoutSignalOnALink(actors, testInfo);
  await page.screenshot({ path: testInfo.outputPath('unirme-offline.png') });
  // Each change reaches the page before the next: it gets its "online" and "offline" events.
  for (let flap = 0; flap < 4; flap += 1) {
    await context.setOffline(false);
    await page.waitForFunction(() => navigator.onLine);
    await context.setOffline(true);
    await page.waitForFunction(() => !navigator.onLine);
  }
  // Without signal it ends on a screen, not half way through a read.
  await expect(lost(page).or(joinButton(page))).toBeVisible({ timeout: 60_000 });
  await context.setOffline(false);
  await expect(joinButton(page)).toBeVisible({ timeout: 30_000 });
  await context.setOffline(true);
  await expect(joinButton(page)).toBeVisible(); // what was read stays
  await context.setOffline(false);
  await expect(joinButton(page)).toBeEnabled();
  expect(errors).toEqual([]);
});

test('/unirme: "online" with a network that still does not pass keeps a way out', async ({
  actors,
}, testInfo) => {
  const { page, context } = await withoutSignalOnALink(actors, testInfo);
  const reads =
    /google\.firestore\.v1\.Firestore\/Listen|documents:batchGet|documents\/distributors/;
  let dropped = 0;
  await context.route(reads, (route) => {
    dropped += 1;
    return route.abort('internetdisconnected');
  });
  await context.setOffline(false);
  await expect.poll(() => dropped, { timeout: 60_000 }).toBeGreaterThan(0);
  // The way out: the screen gives up on the read and offers to try again.
  const retry = page.getByRole('button', { name: 'Reintentar' });
  await expect(page.getByRole('heading', { name: 'No pudimos abrir la invitación.' })).toBeVisible({
    timeout: 60_000,
  });
  await expect(retry).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('unirme-weak.png') });
  await context.unroute(reads);
  await retry.click();
  await expect(joinButton(page)).toBeVisible({ timeout: 60_000 });
});
