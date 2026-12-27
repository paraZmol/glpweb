import { expect, type Page, test } from '@playwright/test';
import { SEED_DISTRIBUTORS } from '../seed/data';
import { createTestAccount, uniqueTag } from './support/emulator-admin';
import {
  ADDRESS_FIELD,
  CONFIRM_POINT,
  openHomeMap,
  PARK_LABEL,
  searchHomeAddress,
} from './support/home-point';
import { signInAs } from './support/sign-in';
import { dismissStorageNotice } from './support/storage-notice';

test.skip(
  process.env.E2E_EMULATORS !== 'true',
  'Needs the seeded emulators: run with E2E_EMULATORS=true',
);

// PLAN 4.8 for the visitor and the signed-in customer, in the dark and in the light, on both
// devices of the run; and the pin dragged to another door.

const { a } = SEED_DISTRIBUTORS;
const where = (page: Page) => page.getByRole('region', { name: 'Dónde entregar' });
const stored = (page: Page) =>
  page.evaluate(() => window.localStorage.getItem('hornilla.lastLocation') ?? '');

function watchConsole(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    // With the address of what failed: a bare "status of 400" (seen once on CI) names nothing.
    if (message.type() === 'error') errors.push(`${message.text()} ${message.location().url}`);
  });
  return errors;
}

test.beforeEach(async ({ page }) => {
  await dismissStorageNotice(page);
});

const PEOPLE = [
  { who: 'a visitor', path: '/', isSignedIn: false },
  { who: 'a signed-in customer', path: '/inicio', isSignedIn: true },
];

for (const colorScheme of ['light', 'dark'] as const) {
  for (const { who, path, isSignedIn } of PEOPLE) {
    test(`${who} finds by address, ${colorScheme}; the address stays on the device`, async ({
      page,
    }, testInfo) => {
      const errors = watchConsole(page);
      await page.emulateMedia({ colorScheme });
      if (isSignedIn) await signInAs(page, await createTestAccount(uniqueTag(testInfo)), path);
      else await page.goto(path);
      // Whatever leaves for a server other than the geocoder must not carry the address.
      const leaked: string[] = [];
      page.on('request', (request) => {
        if (request.url().includes('nominatim')) return;
        if (/Parque(\+|%20| )Uno/.test(`${request.url()} ${request.postData() ?? ''}`)) {
          leaked.push(request.url());
        }
      });

      await searchHomeAddress(page, 'Parque Uno, Lima');
      await page.getByRole('button', { name: PARK_LABEL }).click();

      await expect(where(page)).toContainText(PARK_LABEL);
      await expect(page.getByRole('article').first()).toContainText(a.name);
      expect(await stored(page)).toContain(PARK_LABEL);
      expect(leaked).toEqual([]);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
      ).toBeLessThanOrEqual(0);
      expect(errors).toEqual([]);
    });
  }
}

test('dragging the mark moves the point that is searched from', async ({ page }) => {
  const errors = watchConsole(page);
  await page.goto('/');
  await openHomeMap(page);
  const map = page.getByRole('group', { name: /Mapa para marcar/ });
  await map.click();
  await page.getByRole('button', { name: CONFIRM_POINT }).click();
  await expect(where(page)).toContainText('Punto marcado en el mapa');
  const first = await stored(page);

  await where(page).getByRole('button', { name: 'Cambiar' }).click();
  await expect(page.getByLabel(ADDRESS_FIELD)).toBeFocused();
  await openHomeMap(page);
  const mark = page.locator('.leaflet-marker-icon');
  await mark.scrollIntoViewIfNeeded();
  const box = await mark.boundingBox();
  const x = (box?.x ?? 0) + (box?.width ?? 0) / 2;
  const y = (box?.y ?? 0) + (box?.height ?? 0) / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 90, y - 40, { steps: 12 });
  await page.mouse.up();
  await page.getByRole('button', { name: CONFIRM_POINT }).click();

  await expect.poll(() => stored(page)).not.toBe(first);
  const point = (text: string) => JSON.parse(text) as { lat: number; lng: number };
  expect(point(await stored(page)).lng).toBeGreaterThan(point(first).lng);
  expect(errors).toEqual([]);
});
