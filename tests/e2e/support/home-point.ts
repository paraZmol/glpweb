// "Entregar en" of the home (PLAN 2.6, 4.8): the address question first, then the device's
// position, then the map with the typed coordinates last. The map services are answered here.
import { expect, type Page } from '@playwright/test';
import { stubMapServices } from './order-fixtures';

export const ADDRESS_FIELD = '¿En qué dirección estás?';
export const OPEN_MAP = 'Marcar en el mapa';
export const CONFIRM_POINT = 'Buscar desde este punto';
/** What the stubbed geocoder answers (support/order-fixtures). */
export const PARK_LABEL = 'Parque Uno, Lima, Perú';

/** Types an address and taps "Buscar", with the geocoder never the real one. */
export async function searchHomeAddress(page: Page, text: string): Promise<void> {
  await stubMapServices(page);
  await page.getByLabel(ADDRESS_FIELD).fill(text);
  await page.getByRole('button', { name: 'Buscar', exact: true }).click();
}

/** Opens the map of "Entregar en", with the tiles never the real ones. */
export async function openHomeMap(page: Page): Promise<void> {
  await stubMapServices(page);
  await page.getByRole('button', { name: OPEN_MAP }).first().click();
  await expect(page.getByRole('group', { name: /Mapa para marcar/ })).toBeVisible();
}

/** Opens the map down to the field of the coordinates. */
export async function openHomeCoordinates(page: Page): Promise<void> {
  await openHomeMap(page);
  await page.getByRole('button', { name: 'Tengo las coordenadas' }).click();
}

/** Searches from a point given by its coordinates, the whole way. */
export async function chooseHomePoint(page: Page, coordinates: string): Promise<void> {
  await openHomeCoordinates(page);
  await page.getByLabel('Coordenadas del punto').fill(coordinates);
  await page.getByRole('button', { name: 'Ir a estas coordenadas' }).click();
  await page.getByRole('button', { name: CONFIRM_POINT }).click();
}
