import { expect, type ElementHandle, type Page } from '@playwright/test';
import { DESKTOP, runOncePerActorDevices, test } from '../support/actors';
import { writeDocument } from '../support/emulator-admin';
import { stubMapServices } from '../support/order-fixtures';
import type { OwnDistributor } from '../support/own-distributor';
import { ownShop } from '../support/own-shop-orders';
import { signInAs } from '../support/sign-in';

test.skip(
  process.env.E2E_EMULATORS !== 'true' || process.env.E2E_ORDERS === 'closed',
  'Needs the seeded emulators with ordering open: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();

// A map of the book removed by opening another card while Leaflet still owes it work: the wheel
// zooms 40 ms after the last turn (its debounce) and a zoom ends 250 ms after it starts. Neither
// timer may outlive the map ("_leaflet_pos", 1 in ~1800 runs of customer-book-screens). Every
// window is opened on purpose, in the page, so it is hit every time. EVERYTHING HERE IS INVENTED.

const HOUR_MS = 3_600_000;
const FIRST = 'Z. Mapa Primera';
const SECOND = 'Z. Mapa Segunda';
const MAP = 'Mapa para marcar el punto de entrega';

async function seedCard(shop: OwnDistributor, name: string, phone: string) {
  const at = new Date(Date.now() - HOUR_MS);
  await writeDocument(`distributors/${shop.id}/customers/${phone}`, {
    phone,
    name,
    addressLine: 'Av. Mapa 5',
    reference: null,
    point: { lat: shop.plant.latitude, lng: shop.plant.longitude },
    pointBy: shop.founder.uid,
    pointAt: at,
    updatedBy: shop.founder.uid,
    updatedAt: at,
    consentBy: shop.founder.uid,
    consentAt: at,
    lastOrderAt: at,
  });
}

/** The map of the open card, once Leaflet has drawn it. */
async function readyMap(page: Page, name: string): Promise<ElementHandle<HTMLElement>> {
  await expect(page.getByRole('heading', { level: 2, name })).toBeVisible();
  const map = page.getByRole('group', { name: MAP });
  await expect(map.locator('.leaflet-marker-icon')).toBeVisible();
  return (await map.elementHandle()) as ElementHandle<HTMLElement>;
}

/**
 * Turns the wheel over the map and opens the other card in the same task: inside the debounce
 * (`debounce`) or once the zoom animation has started (`zooming`). Then it waits, with timers set
 * after Leaflet's (so they run after them), past both, and returns what was thrown meanwhile.
 */
async function wheelThenOpen(page: Page, other: string, window: 'debounce' | 'zooming') {
  const map = await readyMap(page, window === 'debounce' ? FIRST : SECOND);
  const open = (await page
    .getByRole('button', { name: `Editar la ficha de ${other}` })
    .elementHandle()) as ElementHandle<HTMLElement>;
  return page.evaluate(
    async ([map, open, window]) => {
      const thrown: string[] = [];
      const onError = (event: ErrorEvent) => thrown.push(event.message);
      addEventListener('error', onError);
      const after = (ms: number) => new Promise((done) => setTimeout(done, ms));
      const frame = () => new Promise((done) => requestAnimationFrame(done));
      const box = map.getBoundingClientRect();
      const at = { clientX: box.x + box.width / 2, clientY: box.y + box.height / 2 };
      map.dispatchEvent(
        new WheelEvent('wheel', { ...at, deltaY: -120, bubbles: true, cancelable: true }),
      );
      let zooming = false;
      if (window === 'zooming') {
        await after(40);
        for (let i = 0; i < 30 && !zooming; i++) {
          await frame();
          zooming = map.querySelector('.leaflet-zoom-anim') !== null;
        }
      }
      open.click();
      await after(300);
      await frame();
      removeEventListener('error', onError);
      return { thrown, zooming };
    },
    [map, open, window] as const,
  );
}

test('a map removed while the wheel or its zoom is pending throws nothing', async ({
  actors,
}, testInfo) => {
  const shop = await ownShop(testInfo);
  await seedCard(shop, FIRST, '900000081');
  await seedCard(shop, SECOND, '900000082');
  const office = await actors.open(DESKTOP);
  const { page } = office;
  await stubMapServices(page);
  await signInAs(page, shop.person('central'), '/central');
  await page.goto('/central/pedidos');
  await page.getByRole('button', { name: 'Libreta' }).click();
  await page.getByRole('button', { name: `Editar la ficha de ${FIRST}` }).click();

  expect(await wheelThenOpen(page, SECOND, 'debounce')).toEqual({ thrown: [], zooming: false });
  expect(await wheelThenOpen(page, FIRST, 'zooming')).toEqual({ thrown: [], zooming: true });
  await readyMap(page, FIRST);
  expect(office.errors).toEqual([]);
});
