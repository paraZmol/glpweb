// role-walker: walk of fase-4/foco-visible. What the person reaches or must read stays in plain
// view above the bars of the phone; what the walk found and is still open is `test.fail`.
// Each actor opens its own device: it runs once, under the desktop project.
// EVERYTHING IS INVENTED.
import { expect, type Page, type TestInfo } from '@playwright/test';
import { SEED_DISTRIBUTORS, SEED_USERS } from '../../seed/data';
import { type Actors, DESKTOP, PHONE, runOncePerActorDevices, test } from '../support/actors';
import { placePin } from '../support/central-pin';
import {
  createTestAccount,
  uniqueAutoId,
  uniqueTag,
  writeDocument,
} from '../support/emulator-admin';
import { isInPlainView } from '../support/in-plain-view';
import { stubMapServices } from '../support/order-fixtures';
import type { OwnDistributor } from '../support/own-distributor';
import { approveShiftOf, ownShop } from '../support/own-shop-orders';
import { signInAs, signInAsSeedUser } from '../support/sign-in';

test.skip(
  process.env.E2E_EMULATORS !== 'true' || process.env.E2E_ORDERS === 'closed',
  'Needs the seeded emulators with ordering open: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();

const SMALL_PHONE = { ...PHONE, viewport: { width: 360, height: 640 } };

/** The office writes a phone order down and a driver of the same shop stands on `/reparto`. */
async function phoneOrderAndDriver(actors: Actors, testInfo: TestInfo, device: typeof PHONE) {
  const shop: OwnDistributor = await ownShop(testInfo);
  await approveShiftOf(shop, 'uno');
  const office = await actors.open(PHONE);
  await stubMapServices(office.page);
  await signInAs(office.page, shop.person('central'), '/central');
  await office.page.goto('/central/pedidos');
  await office.page.getByRole('button', { name: 'Pedido por teléfono', exact: true }).click();
  await office.page.getByLabel('Nombre de quien llama').fill('Z. Persona');
  await office.page.getByLabel('Celular').fill('900000084');
  await office.page.getByLabel(/^Dirección/).fill('Av. Inventada 123');
  await placePin(office.page, `${shop.plant.latitude}, ${shop.plant.longitude}`);
  await office.page.getByRole('button', { name: /^Agregar Balón/ }).click();
  await office.page.getByLabel('Ya le avisé a la persona que sus datos se anotan.').check();
  await office.page.getByRole('button', { name: 'Registrar pedido' }).click();
  await expect(office.page.getByRole('heading', { level: 2, name: /^Pedido #/ })).toBeVisible();
  const driver = await actors.open(device);
  await stubMapServices(driver.page);
  await signInAs(driver.page, shop.person('uno'), '/reparto');
  return { shop, page: driver.page };
}

const accept = (page: Page) => page.getByRole('button', { name: /^Aceptar este pedido/ });
const onMyWay = (page: Page) => page.getByRole('button', { name: 'Voy en camino' });
const arrived = (page: Page) => page.getByRole('button', { name: 'Llegué' });
const delivered = (page: Page) => page.getByRole('button', { name: /^Entregado/ });
const amount = (page: Page) => page.getByRole('textbox', { name: '¿Con cuánto pagó?' });

async function toTheDoor(page: Page) {
  await accept(page).click();
  await onMyWay(page).click();
  await arrived(page).click();
  await expect(delivered(page)).toBeVisible();
}

/** The enabled controls reached with the key that are left entirely under something else. */
async function hiddenStops(page: Page, key: 'Tab' | 'Shift+Tab'): Promise<string[]> {
  // A toast passes by itself: what is measured is what stays.
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0);
  await page.evaluate((pressed) => {
    window.scrollTo(0, pressed === 'Tab' ? 0 : document.body.scrollHeight);
    (document.activeElement as HTMLElement | null)?.blur();
  }, key);
  const hidden: string[] = [];
  for (let press = 0; press < 20; press += 1) {
    await page.keyboard.press(key);
    const stop = () =>
      page.evaluate(() => {
        const element = document.activeElement as HTMLElement;
        // A disabled button lets the pointer through: a hit test says nothing about it.
        if (element === document.body || element.matches(':disabled, [aria-disabled="true"]')) {
          return null;
        }
        const box = element.getBoundingClientRect();
        const x = box.left + box.width / 2;
        const seen = [0.15, 0.5, 0.85].some((part) => {
          const hit = document.elementFromPoint(x, box.top + box.height * part);
          return hit !== null && element.contains(hit);
        });
        return seen ? null : (element.getAttribute('aria-label') ?? element.innerText);
      });
    // The page may still be scrolling to the control.
    await expect
      .poll(stop, { timeout: 2_000 })
      .toBeNull()
      .catch(async () => hidden.push((await stop()) ?? 'moving'));
  }
  return hidden;
}

for (const [width, height] of [
  [390, 844],
  [360, 640],
  [844, 390],
] as const) {
  test(`nothing reached with the keyboard hides under "Voy en camino" or "Llegué" (${width}×${height})`, async ({
    actors,
  }, testInfo) => {
    test.setTimeout(120_000);
    const device = { ...PHONE, viewport: { width, height } };
    const { page } = await phoneOrderAndDriver(actors, testInfo, device);
    await accept(page).click();
    await expect(onMyWay(page)).toBeVisible();
    // The button comes before the address, which is read apart: what is measured is the order
    // drawn whole, not its skeleton.
    await expect(page.getByRole('region', { name: 'Dirección' })).toBeVisible();
    expect(await hiddenStops(page, 'Tab')).toEqual([]);
    expect(await hiddenStops(page, 'Shift+Tab')).toEqual([]);
    await onMyWay(page).click();
    await expect(arrived(page)).toBeVisible();
    expect(await hiddenStops(page, 'Tab')).toEqual([]);
    expect(await hiddenStops(page, 'Shift+Tab')).toEqual([]);
  });
}

// Each return reads the contact again; the Tab walk returns by itself when it wraps past the end
// of the page. Its skeleton moved the order under the control just reached (CI, 2027-01-01).
test('coming back to the screen, the address of the order in hand stays in place', async ({
  actors,
}, testInfo) => {
  const { page } = await phoneOrderAndDriver(actors, testInfo, SMALL_PHONE);
  await accept(page).click();
  await expect(page.getByRole('region', { name: 'Dirección' })).toBeVisible();
  const sawSkeleton = await page.evaluate(async () => {
    let seen = false;
    const observer = new MutationObserver(() => {
      seen ||= document.body.innerText.includes('Cargando la dirección');
    });
    observer.observe(document.body, { childList: true, subtree: true });
    window.dispatchEvent(new Event('focus'));
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    observer.disconnect();
    return seen;
  });
  expect(sawSkeleton).toBe(false);
});

test('suspended by the platform with the payment open: "Entregado" turns off and says why, in view', async ({
  actors,
}, testInfo) => {
  test.setTimeout(150_000);
  const { shop, page } = await phoneOrderAndDriver(actors, testInfo, SMALL_PHONE);
  await toTheDoor(page);
  await page.getByRole('button', { name: 'Justo' }).click();
  await expect(delivered(page)).toBeEnabled({ timeout: 45_000 });
  const admin = await actors.open(DESKTOP);
  await signInAsSeedUser(admin.page, 'admin');
  await admin.page.goto(`/plataforma/altas/${shop.id}`);
  await admin.page.getByRole('button', { name: 'Suspender', exact: true }).click();
  await admin.page.getByRole('button', { name: 'Sí, suspender', exact: true }).click();
  await expect(admin.page.getByText('Distribuidora suspendida.')).toBeVisible();
  await expect(delivered(page)).toBeDisabled();
  const why = page.getByText('La distribuidora está en solo lectura: el pedido no puede avanzar.');
  await expect.poll(() => isInPlainView(why)).toBe(true);
});

// Fixed 2026-12-26: the button pressed went away with its step and nothing took the focus, so the
// keyboard and the screen reader started again from the top of the page. Now the step does.
test('after each step taken by keyboard the focus stays on the step of the order', async ({
  actors,
}, testInfo) => {
  const { page } = await phoneOrderAndDriver(actors, testInfo, SMALL_PHONE);
  const focused = page.locator(':focus');
  await accept(page).focus();
  await page.keyboard.press('Enter');
  await expect(focused).toHaveText('Pedido · Por salir');
  await onMyWay(page).focus();
  await page.keyboard.press('Enter');
  await expect(focused).toHaveText('Pedido · En camino');
  await arrived(page).focus();
  await page.keyboard.press('Enter');
  await expect(focused).toHaveText('Pedido · Llegaste');
});

/**
 * What the key reaches while toasts are on screen, pressed without waiting for them to leave:
 * the stops that are a toast or that a toast lies over, and how many stops had a toast showing.
 */
async function stopsUnderToasts(page: Page, key: 'Tab' | 'Shift+Tab') {
  const underToasts: string[] = [];
  let withToasts = 0;
  for (let press = 0; press < 20; press += 1) {
    await page.keyboard.press(key);
    // Two frames: the browser has scrolled to the control and drawn it.
    const stop = await page.evaluate(async () => {
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      const element = document.activeElement as HTMLElement;
      const toasts = document.querySelectorAll('[data-sonner-toast]').length;
      // Past the first or the last stop the page itself holds the focus.
      if (element === document.body) return { toasts, under: null };
      const name = element.getAttribute('aria-label') ?? element.innerText.slice(0, 40);
      if (element.closest('[data-sonner-toaster]')) return { toasts, under: `toast: ${name}` };
      const box = element.getBoundingClientRect();
      const isUnder = [0.15, 0.5, 0.85].some((part) => {
        const hit = document.elementFromPoint(
          box.left + box.width / 2,
          box.top + box.height * part,
        );
        return hit?.closest('[data-sonner-toast]') != null;
      });
      return { toasts, under: isUnder ? name : null };
    });
    withToasts += stop.toasts > 0 ? 1 : 0;
    if (stop.under) underToasts.push(stop.under);
  }
  return { underToasts, withToasts };
}

/** Whether the page has not scrolled over a few frames: the smooth scroll of a step has ended. */
const isScrollStill = (page: Page) =>
  page.evaluate(async () => {
    const before = window.scrollY;
    for (let frame = 0; frame < 5; frame += 1) {
      await new Promise((done) => requestAnimationFrame(done));
    }
    return window.scrollY === before;
  });

for (const device of [SMALL_PHONE, PHONE]) {
  const { width, height } = device.viewport;
  test(`the toasts of the steps neither take the Tab key nor cover what it reaches (${width}×${height})`, async ({
    actors,
  }, testInfo) => {
    const { page } = await phoneOrderAndDriver(actors, testInfo, device);
    await accept(page).focus();
    await page.keyboard.press('Enter');
    await onMyWay(page).focus();
    await page.keyboard.press('Enter');
    // Stacked over the top bar: "Es tuyo…" and "Vas en camino.".
    await expect(page.getByText('Vas en camino.')).toBeVisible();
    const step = page.locator(':focus');
    await expect(step).toHaveText('Pedido · En camino');
    await expect.poll(() => isScrollStill(page)).toBe(true);
    expect(await isInPlainView(step)).toBe(true);
    // What Shift+Tab brings down from above stops below the whole stack.
    const room = await page.evaluate(async () => {
      const toasts = [...document.querySelectorAll('[data-sonner-toast]')];
      await Promise.all(
        toasts.flatMap((node) => node.getAnimations().map((each) => each.finished)),
      );
      return {
        toastsReach: Math.max(...toasts.map((node) => node.getBoundingClientRect().bottom)),
        keptFree: parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop),
      };
    });
    expect(room.keptFree).toBeGreaterThanOrEqual(room.toastsReach);
    // Shift+Tab reaches "Saltar al contenido", drawn at the top where the toasts are.
    for (const key of ['Shift+Tab', 'Tab'] as const) {
      const { underToasts, withToasts } = await stopsUnderToasts(page, key);
      expect(underToasts, `${key} under the toasts`).toEqual([]);
      expect(withToasts, `${key} walked while toasts showed`).toBeGreaterThan(0);
    }
  });
}

test('the toast at the bottom of the phone neither takes the Tab key nor covers what it brings up', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  const { page } = await actors.open(SMALL_PHONE);
  await stubMapServices(page);
  await signInAs(page, shop.person('central'), '/central');
  await page.goto('/central/pedidos');
  await page.getByRole('button', { name: 'Pedido por teléfono', exact: true }).click();
  await page.getByLabel('Nombre de quien llama').fill('Z. Persona');
  await page.getByLabel('Celular').fill('900000085');
  await page.getByLabel(/^Dirección/).fill('Av. Inventada 123');
  await placePin(page, `${shop.plant.latitude}, ${shop.plant.longitude}`);
  await page.getByRole('button', { name: /^Agregar Balón/ }).click();
  await page.getByLabel('Ya le avisé a la persona que sus datos se anotan.').check();
  await page.getByRole('button', { name: 'Registrar pedido' }).click();
  const toast = page.locator('[data-sonner-toast]', { hasText: /^Registraste el pedido #/ });
  await expect(toast).toBeVisible();
  await toast.evaluate((node) => Promise.all(node.getAnimations().map((each) => each.finished)));
  // What Tab brings up from below stops this far from the bottom: above the whole toast.
  const room = await toast.evaluate((node) => ({
    toastFromBottom: window.innerHeight - node.getBoundingClientRect().top,
    keptFree: parseFloat(getComputedStyle(document.documentElement).scrollPaddingBottom),
  }));
  expect(room.keptFree).toBeGreaterThanOrEqual(room.toastFromBottom);
  await expect(page.getByRole('heading', { level: 2, name: /^Pedido #/ })).toBeFocused();
  const { underToasts, withToasts } = await stopsUnderToasts(page, 'Tab');
  expect(underToasts).toEqual([]);
  expect(withToasts).toBeGreaterThan(0);
});

// From a field reached by focus: what the amount is missing is brought into view with it.
test('typing too little, how much is missing is in view', async ({ actors }, testInfo) => {
  test.setTimeout(120_000);
  const { page } = await phoneOrderAndDriver(actors, testInfo, SMALL_PHONE);
  await toTheDoor(page);
  // Once the 30 s of the door are over: the bar is the one the driver collects with.
  await expect(page.getByRole('button', { name: /^Entregado · / })).toBeVisible({
    timeout: 45_000,
  });
  await amount(page).focus();
  await page.keyboard.type('10');
  const missing = page.getByText(/No alcanza: faltan S\/\s40\.00/);
  await expect(missing).toBeVisible();
  await expect.poll(() => isInPlainView(missing), { timeout: 4_000 }).toBe(true);
});

test('"Unirme" without signal says so in view, and joins once the signal is back', async ({
  actors,
}, testInfo) => {
  const { a: distributor } = SEED_DISTRIBUTORS;
  const code = uniqueAutoId('Walk');
  const now = new Date();
  await writeDocument(`distributors/${distributor.id}/invites/${code}`, {
    role: 'driver',
    email: null,
    distributorName: distributor.name,
    invitedByName: SEED_USERS.ownerA.displayName,
    status: 'pending',
    createdBy: distributor.members[0].user.uid,
    createdAt: now,
    updatedAt: now,
  });
  const { page, context, errors } = await actors.open(SMALL_PHONE);
  await signInAs(page, await createTestAccount(uniqueTag(testInfo)), '/inicio');
  await page.goto(`/unirme#d=${distributor.id}&c=${code}`);
  const join = page.getByRole('button', { name: /^Unirme a / });
  await expect(join).toBeVisible();
  await join.focus();
  await context.setOffline(true);
  const notice = page.getByText('Sin conexión: para unirte necesitas internet.');
  await expect(notice).toBeVisible();
  await expect(join).toBeDisabled();
  await context.setOffline(false);
  await expect(join).toBeEnabled();
  await join.click();
  await expect(page).toHaveURL(/\/reparto$/);
  expect(errors).toEqual([]);
});

test('the screens of this walk still answer the other roles with their own 403', async ({
  actors,
}) => {
  const visitor = await actors.open(PHONE);
  for (const path of ['/reparto', '/central/pedidos']) {
    await visitor.page.goto(path);
    await expect(visitor.page).toHaveURL(/\/ingresar/);
  }
  for (const [who, asked] of [
    ['driverA', '/central/pedidos'],
    ['dispatcherA', '/reparto'],
    ['customer', '/reparto'],
    ['customer', '/central/pedidos'],
  ] as const) {
    const { page } = await actors.open(PHONE);
    await signInAsSeedUser(page, who);
    await page.goto(asked);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Esta parte no es para tu cuenta.' }),
    ).toBeVisible();
  }
});
