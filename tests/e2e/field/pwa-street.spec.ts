// PLAN 7.1 and 7.2 under street conditions: no signal on opening and in the middle of use, slow
// roads, a new version while something is half typed, other accounts on the same phone, an app
// already installed. Allowed service worker, like pwa.spec.ts (the rest of the battery blocks it).
import { type Browser, expect, type Page, test } from '@playwright/test';
import { PHONE } from '../support/actors';
import { uniqueTag } from '../support/emulator-admin';
import { signInAsSeedUser, signOutHere } from '../support/sign-in';
import { createDriverWithoutShift, signInStaff } from '../support/staff-actions';
import { dismissStorageNotice } from '../support/storage-notice';
import { lookAway, makeLookable } from '../support/tab-visibility';
import { publishWorkerVersion } from '../support/worker-version';
import { slowThreeG } from './street';

test.use({ serviceWorkers: 'allow' });
// Nothing here depends on the size of the screen, and the cases that look at the layout set
// their own (360, 390 and 1440 px): once is enough. Each case installs the worker, which
// downloads the whole app from the one preview server every worker of the run shares.
test.skip(({ isMobile }) => !isMobile, 'Sets its own sizes: runs once, under the phone project');

const OFFLINE_BANNER = 'Sin conexión. Mostrando lo último que se guardó.';
const NEW_VERSION = 'Hay una versión nueva de Hornilla.';
const UNSAVED = 'Lo que escribiste y no enviaste se perderá si actualizas ahora.';
const STALLED = 'La actualización está tardando más de lo normal.';
const STALLED_AGAIN = 'Si sigue igual, cierra y abre Hornilla.';
/** How long "Actualizando…" waits before it gives up (UPDATE_STALL_MS), and a little more. */
const STALL_MS = '00:11';
const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

const needsEmulators = () =>
  test.skip(
    process.env.E2E_EMULATORS !== 'true',
    'Needs the seeded emulators: run with E2E_EMULATORS=true',
  );

async function waitForWorker(page: Page) {
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect
    .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null))
    .toBe(true);
}

/** Waits until no transition or animation is running (a theme change fades its colours). */
const animationsDone = (page: Page) =>
  page.evaluate(() => Promise.all(document.getAnimations().map((animation) => animation.finished)));

/** Every URL the worker keeps, across all its caches. */
const cachedUrls = (page: Page) =>
  page.evaluate(async () => {
    const urls: string[] = [];
    for (const name of await caches.keys()) {
      urls.push(...(await (await caches.open(name)).keys()).map((request) => request.url));
    }
    return urls;
  });

/** Chromium's install event (headless never fires it). */
async function offerInstall(page: Page) {
  await page.evaluate(() => {
    window.dispatchEvent(
      Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
        prompt: () => Promise.resolve(),
        userChoice: Promise.resolve({ outcome: 'dismissed' }),
      }),
    );
  });
}

/** `serviceWorkers: 'block'` for the cases about the install offer, which needs no worker. */
async function idleDriver(
  browser: Browser,
  tag: string,
  serviceWorkers: 'allow' | 'block' = 'allow',
) {
  const context = await browser.newContext({ serviceWorkers });
  await dismissStorageNotice(context);
  const page = await context.newPage();
  const account = await createDriverWithoutShift(tag);
  await signInStaff(page, account);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sin jornada aprobada.');
  return { context, page, account };
}

test('a driver who is signed in reopens the app with no signal and sees what he had', async ({
  browser,
}, testInfo) => {
  needsEmulators();
  const { context, page } = await idleDriver(browser, uniqueTag(testInfo));
  await waitForWorker(page);

  await context.setOffline(true);
  await page.reload();

  // Not a white page and not the browser's dinosaur: the app, its banner and the driver's home.
  await expect(page.getByText(OFFLINE_BANNER)).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page).toHaveURL(/\/reparto$/);

  await context.setOffline(false);
  await expect(page.getByText(OFFLINE_BANNER)).toHaveCount(0);
  await context.close();
});

test('signing out leaves nothing of the person in what the worker kept, for the next account', async ({
  browser,
}, testInfo) => {
  needsEmulators();
  const { context, page, account } = await idleDriver(browser, uniqueTag(testInfo));
  await waitForWorker(page);
  await page.getByRole('link', { name: 'Abrir jornada' }).first().click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tu jornada.');

  await page.goto('/cuenta');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tu cuenta.');
  await signOutHere(page);
  // The worker keeps serving the app offline, but the shell it serves carries no account.
  await context.setOffline(true);
  await page.goto('/reparto');
  await expect(page.getByText(OFFLINE_BANNER)).toBeVisible();
  await expect(page.locator('body')).not.toContainText(account.displayName);
  await expect(page.getByRole('heading', { level: 1 })).not.toContainText('jornada');
  await context.setOffline(false);

  // Another account on the same phone gets its own area, none of the driver's.
  await signInAsSeedUser(page, 'customer');
  await expect(page.locator('body')).not.toContainText(account.displayName);

  const shell = await page.evaluate(async () => {
    const response = await caches.match('/index.html');
    return response ? await response.text() : '';
  });
  expect(shell).not.toContain(account.displayName);
  expect(shell).not.toContain(account.email);
  expect(shell).not.toContain(account.uid);
  // Only files of the app, none per account or per route (a route is never a cache entry).
  for (const url of await cachedUrls(page)) {
    expect(new URL(url).pathname, url).toMatch(/^\/(assets\/|icons\/|[^/]+\.[a-z0-9]+$)/);
  }
  await context.close();
});

test('an app already open as an installed app offers no installation', async ({
  browser,
}, testInfo) => {
  needsEmulators();
  const context = await browser.newContext({ serviceWorkers: 'block' });
  await dismissStorageNotice(context);
  const page = await context.newPage();
  // What an installed app answers (Playwright cannot set this media feature).
  await page.addInitScript(() => {
    const original = window.matchMedia.bind(window);
    window.matchMedia = (query: string) =>
      query.includes('display-mode: standalone')
        ? new Proxy(original('all'), {
            get: (target, key) => {
              if (key === 'matches') return true;
              const value = Reflect.get(target, key, target);
              return typeof value === 'function' ? value.bind(target) : value;
            },
          })
        : original(query);
  });
  await signInStaff(page, await createDriverWithoutShift(uniqueTag(testInfo)));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sin jornada aprobada.');
  await offerInstall(page);
  await expect(page.getByRole('region', { name: 'Instalar Hornilla' })).toHaveCount(0);
  await page.goto('/cuenta');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tu cuenta.');
  await offerInstall(page);
  await expect(page.getByRole('button', { name: 'Instalar' })).toHaveCount(0);
  await context.close();
});

test('in the account the panel never shows up alone and is not closable for good', async ({
  page,
  context,
}) => {
  needsEmulators();
  await dismissStorageNotice(context);
  await signInAsSeedUser(page, 'customer');
  await page.goto('/cuenta');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tu cuenta.');
  await expect(page.getByRole('button', { name: 'Instalar' })).toHaveCount(0);

  // Closing the driver's card (the mark in this device) does not hide the account panel.
  await page.evaluate(() => localStorage.setItem('hornilla.installHintDismissed', '1'));
  await offerInstall(page);
  await expect(page.getByRole('button', { name: 'Instalar' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Ahora no|Entendido/ })).toHaveCount(0);
});

test('the install card reads well and does not overflow at 390 and 1440, light and dark', async ({
  browser,
}, testInfo) => {
  needsEmulators();
  const { context, page } = await idleDriver(browser, uniqueTag(testInfo), 'block');
  await offerInstall(page);
  const card = page.getByRole('region', { name: 'Instalar Hornilla' });
  await expect(card).toBeVisible();
  const { AxeBuilder } = await import('@axe-core/playwright');
  for (const size of [PHONE.viewport, { width: 1440, height: 900 }]) {
    for (const scheme of ['light', 'dark'] as const) {
      await page.setViewportSize(size);
      await page.emulateMedia({ colorScheme: scheme });
      await animationsDone(page);
      const noOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      );
      expect(noOverflow, `horizontal scroll at ${size.width} ${scheme}`).toBe(true);
      const { violations } = await new AxeBuilder({ page }).include('main').analyze();
      expect(
        violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`),
        `axe at ${size.width} ${scheme}`,
      ).toEqual([]);
      await testInfo.attach(`install-card-${size.width}-${scheme}`, {
        body: await card.screenshot(),
        contentType: 'image/png',
      });
    }
  }
  await context.close();
});

/** Bottom edge of `locator` and top edge of the bottom bar, after scrolling to the very end. */
async function edgesAtTheEnd(page: Page, buttonName: string) {
  await page.evaluate(() =>
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }),
  );
  const button = await page.getByRole('button', { name: buttonName }).boundingBox();
  const bar = await page.getByRole('navigation', { name: 'Principal' }).boundingBox();
  return { buttonBottom: (button?.y ?? 0) + (button?.height ?? 0), barTop: bar?.y ?? 0 };
}

// Found by the ux reviewer: at 360 px the last buttons of the card must not end under the bar.
test('at 360 px, scrolled to the end, the card buttons stay above the bottom bar', async ({
  browser,
}, testInfo) => {
  needsEmulators();
  const tag = uniqueTag(testInfo);
  for (const userAgent of [undefined, IPHONE_SAFARI]) {
    const context = await browser.newContext({
      serviceWorkers: 'block',
      viewport: { width: 360, height: 740 },
      ...(userAgent ? { userAgent } : {}),
    });
    await dismissStorageNotice(context);
    const page = await context.newPage();
    await signInStaff(page, await createDriverWithoutShift(`${tag}${userAgent ? 'i' : 'a'}`));
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sin jornada aprobada.');
    if (!userAgent) await offerInstall(page);
    for (const name of userAgent ? ['Entendido'] : ['Instalar', 'Ahora no']) {
      const { buttonBottom, barTop } = await edgesAtTheEnd(page, name);
      expect(buttonBottom, `"${name}" under the bar`).toBeLessThanOrEqual(barTop);
    }
    await context.close();
  }
});

test('on a slow 3G road the first visit shows the app and the worker finishes in the background', async ({
  browser,
}) => {
  needsEmulators();
  test.setTimeout(180_000);
  const context = await browser.newContext({ serviceWorkers: 'allow' });
  await dismissStorageNotice(context);
  const page = await context.newPage();
  await slowThreeG(context, page);
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Pide tu gas', {
    timeout: 60_000,
  });
  // The worker's own downloads do not run through the page's throttling: it ends on its own,
  // and from then on the app opens without a connection.
  await waitForWorker(page);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Pide tu gas');
  await context.close();
});

test('a visit cut off while the worker was still installing is completed on the next one', async ({
  browser,
}) => {
  needsEmulators();
  const context = await browser.newContext({ serviceWorkers: 'allow' });
  await dismissStorageNotice(context);
  const page = await context.newPage();
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await context.setOffline(true);
  await page.waitForTimeout(1500);
  await context.setOffline(false);
  // Whatever happened in the middle, the app keeps working online and the worker ends up active.
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Pide tu gas');
  await waitForWorker(page);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Pide tu gas');
  await context.close();
});

test('with the tab in the background and back, the app and its worker go on as they were', async ({
  page,
  context,
}) => {
  needsEmulators();
  await dismissStorageNotice(context);
  await makeLookable(page);
  await page.goto('/');
  await waitForWorker(page);
  await lookAway(page, 'hidden');
  await context.setOffline(true);
  await context.setOffline(false);
  await lookAway(page, 'visible');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Pide tu gas');
  await expect(page.getByText(OFFLINE_BANNER)).toHaveCount(0);
  expect(await page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
});

test.describe('a new version in the street', () => {
  // Each new version reaches only its test's context (support/worker-version.ts).
  const publish = async (page: Page) => {
    await publishWorkerVersion(page);
    await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.update());
  };
  /** Publishes, presses "Actualizar" on the notice and returns the notice. */
  const pressUpdate = async (page: Page) => {
    await publish(page);
    const notice = page.getByRole('region', { name: 'Versión nueva' });
    await expect(notice).toContainText(NEW_VERSION);
    await notice.getByRole('button', { name: 'Actualizar' }).click();
    return notice;
  };
  /** The notice went away and the new worker controls the page: it updated without asking. */
  const expectUpdatedWithoutAsking = async (page: Page) => {
    await expect(page.getByRole('region', { name: 'Versión nueva' })).toHaveCount(0);
    await expect
      .poll(() =>
        page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.waiting),
      )
      .toBeFalsy();
  };

  // A half-written field must not be lost because a form was sent and refused: the text is still
  // there, so the warning has to ask. Found by the field tester (PLAN 7.2, "no pierde lo escrito").
  test('a text refused by its form is still unsent: the update asks first', async ({
    page,
    context,
  }) => {
    needsEmulators();
    await dismissStorageNotice(context);
    await page.goto('/');
    await waitForWorker(page);
    await page.getByRole('button', { name: 'Escribir las coordenadas' }).click();
    const field = page.getByLabel('Coordenadas del punto');
    await field.fill('-12.0464');
    await page.getByRole('button', { name: 'Ir a estas coordenadas' }).click();
    await expect(field).toHaveValue('-12.0464');
    await publish(page);
    const notice = page.getByRole('region', { name: 'Versión nueva' });
    await expect(notice).toContainText(NEW_VERSION);
    await notice.getByRole('button', { name: 'Actualizar' }).click();
    await expect(notice).toContainText(UNSAVED);
  });

  test('a text typed, then the screen left and opened again empty: no false question', async ({
    page,
    context,
  }) => {
    needsEmulators();
    await dismissStorageNotice(context);
    await page.goto('/');
    await waitForWorker(page);
    await page.getByRole('button', { name: 'Escribir las coordenadas' }).click();
    await page.getByLabel('Coordenadas del punto').fill('-12.0464');
    await page
      .getByRole('link', { name: /cookies/i })
      .first()
      .click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Cookies');
    await page.goBack();
    await expect(page.getByRole('button', { name: 'Escribir las coordenadas' })).toBeVisible();
    await pressUpdate(page);
    await expectUpdatedWithoutAsking(page);
  });

  test('a half phone order made only with buttons still asks before updating', async ({
    page,
    context,
  }) => {
    needsEmulators();
    test.skip(process.env.E2E_ORDERS === 'closed', 'Needs ordering open');
    await dismissStorageNotice(context);
    await signInAsSeedUser(page, 'dispatcherA');
    await waitForWorker(page);
    await page.goto('/central/pedidos');
    await page.getByRole('button', { name: 'Pedido por teléfono', exact: true }).click();
    // No field typed: one cylinder added with its button.
    await page
      .getByRole('button', { name: /^Agregar Balón/ })
      .first()
      .click();
    const notice = await pressUpdate(page);
    await expect(notice).toContainText(UNSAVED);
  });

  test('coming back to a tab hidden for long asks for the new version at once', async ({
    page,
    context,
  }) => {
    needsEmulators();
    await dismissStorageNotice(context);
    await makeLookable(page);
    await page.clock.install();
    await page.goto('/');
    await waitForWorker(page);
    await publishWorkerVersion(page);
    await lookAway(page, 'hidden');
    // The hourly check skipped the hidden tab; eleven minutes later it is seen again.
    await page.clock.fastForward('11:00');
    await lookAway(page, 'visible');
    await expect(page.getByRole('region', { name: 'Versión nueva' })).toContainText(NEW_VERSION);
  });

  test('if the new version never takes over, "Actualizando…" gives a way to try again', async ({
    page,
    context,
  }) => {
    needsEmulators();
    await dismissStorageNotice(context);
    // The 10 s the strip waits before calling it stalled pass on the page's clock, not the test's.
    await page.clock.install();
    await page.goto('/');
    await waitForWorker(page);
    // The message that lets the new worker take over gets lost on the way.
    await page.evaluate(() => {
      Object.assign(window, { hornillaPostMessage: ServiceWorker.prototype.postMessage });
      ServiceWorker.prototype.postMessage = () => undefined;
    });
    const notice = await pressUpdate(page);
    await expect(notice.getByRole('button', { name: 'Actualizando…' })).toBeVisible();
    // While it updates there is nothing to put off.
    await expect(notice.getByRole('button', { name: 'Después' })).toHaveCount(0);
    await page.clock.fastForward(STALL_MS);
    await expect(notice).toContainText(STALLED);
    await expect(notice).not.toContainText(STALLED_AGAIN);
    await expect(notice.getByRole('button', { name: 'Después' })).toBeEnabled();
    // A second try that fails too says what is left to do.
    await notice.getByRole('button', { name: 'Intentar de nuevo' }).click();
    await expect(notice.getByRole('button', { name: 'Actualizando…' })).toBeVisible();
    await page.clock.fastForward(STALL_MS);
    await expect(notice).toContainText(STALLED_AGAIN);
    await page.evaluate(() => {
      const saved = (window as unknown as { hornillaPostMessage: ServiceWorker['postMessage'] })
        .hornillaPostMessage;
      ServiceWorker.prototype.postMessage = saved;
    });
    await notice.getByRole('button', { name: 'Intentar de nuevo' }).click();
    await expectUpdatedWithoutAsking(page);
  });

  // ux reviewer: the driver's buttons are 56 px, apart, and the focus never gets lost.
  test('on the driver routes the strip has 56 px buttons and gives the focus back', async ({
    browser,
  }, testInfo) => {
    needsEmulators();
    const { context, page } = await idleDriver(browser, uniqueTag(testInfo));
    await page.setViewportSize({ width: 360, height: 740 });
    await waitForWorker(page);
    await page.getByRole('link', { name: 'Abrir jornada' }).first().click();
    const field = page.getByLabel('Kilometraje al salir');
    await field.fill('12345');
    const notice = await pressUpdate(page);
    await expect(notice).toContainText(UNSAVED);
    const keep = notice.getByRole('button', { name: 'Seguir editando' });
    const force = notice.getByRole('button', { name: 'Actualizar igual' });
    const [keepBox, forceBox] = [await keep.boundingBox(), await force.boundingBox()];
    expect(keepBox?.height).toBe(56);
    expect(forceBox?.height).toBe(56);
    const sameRow = Math.abs((keepBox?.y ?? 0) - (forceBox?.y ?? 0)) < 1;
    const gap = sameRow
      ? (forceBox?.x ?? 0) - ((keepBox?.x ?? 0) + (keepBox?.width ?? 0))
      : (forceBox?.y ?? 0) - ((keepBox?.y ?? 0) + (keepBox?.height ?? 0));
    expect(gap).toBeGreaterThanOrEqual(12);
    await expect(keep).toBeFocused();

    await keep.click();
    await expect(field).toBeFocused();
    // Nothing typed left on screen: "Después" gives the focus to the heading of the screen.
    await field.fill('');
    await notice.getByRole('button', { name: 'Después' }).click();
    await expect(notice).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
    await context.close();
  });

  test('scrolled down, coming back to the home of the area shows the strip again', async ({
    browser,
  }, testInfo) => {
    needsEmulators();
    const { context, page } = await idleDriver(browser, uniqueTag(testInfo));
    await page.setViewportSize({ width: 360, height: 640 });
    await waitForWorker(page);
    await offerInstall(page);
    await publish(page);
    const notice = page.getByRole('region', { name: 'Versión nueva' });
    await expect(notice).toContainText(NEW_VERSION);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect(notice).not.toBeInViewport();
    await page.getByRole('link', { name: 'Jornada', exact: true }).first().click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tu jornada.');
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.goBack();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sin jornada aprobada.');
    // Whole, not cut by the scroll kept from before.
    await expect(notice).toBeInViewport({ ratio: 1 });
    await context.close();
  });

  test('"Después" keeps the person where they are; no signal does not break the check', async ({
    page,
    context,
  }) => {
    needsEmulators();
    await dismissStorageNotice(context);
    await page.goto('/');
    await waitForWorker(page);
    await context.setOffline(true);
    // Asking the server for a version with no signal ends quietly: no notice, no error screen.
    await page.evaluate(async () => {
      await (await navigator.serviceWorker.getRegistration())?.update().catch(() => undefined);
    });
    await expect(page.getByRole('region', { name: 'Versión nueva' })).toHaveCount(0);
    await context.setOffline(false);
    await publish(page);
    const notice = page.getByRole('region', { name: 'Versión nueva' });
    await expect(notice).toContainText(NEW_VERSION);
    await notice.getByRole('button', { name: 'Después' }).click();
    await expect(notice).toHaveCount(0);
    await page.goto('/cookies');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Cookies');
  });

  test('another tab took the new version: this old tab does not stay blank on a new screen', async ({
    browser,
  }) => {
    needsEmulators();
    const context = await browser.newContext({ serviceWorkers: 'allow' });
    await dismissStorageNotice(context);
    const tabA = await context.newPage();
    await tabA.goto('/');
    await waitForWorker(tabA);
    await publish(tabA);
    const tabB = await context.newPage();
    await tabB.goto('/');
    const noticeB = tabB.getByRole('region', { name: 'Versión nueva' });
    await expect(noticeB).toContainText(NEW_VERSION);
    await noticeB.getByRole('button', { name: 'Actualizar' }).click();
    await expect(noticeB).toHaveCount(0);

    // Tab A still runs the old code; the old files left the cache. Going to a screen it never
    // opened must end in a screen with a way out, never in a blank page.
    await tabA
      .getByRole('link', { name: /cookies/i })
      .first()
      .click();
    await expect
      .poll(async () => (await tabA.locator('body').innerText()).trim().length)
      .toBeGreaterThan(40);
    await context.close();
  });
});
