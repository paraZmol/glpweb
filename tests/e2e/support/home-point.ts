// "Entregar en" of the home (PLAN 2.6, 4.8): the address search and the map open from a button,
// and the typed coordinates are the last way inside them. The map services are answered here.
import { expect, type Page } from '@playwright/test';
import { stubMapServices } from './order-fixtures';

export const OPEN_PICKER = 'Buscar mi dirección en el mapa';
export const CONFIRM_POINT = 'Buscar desde este punto';

/** Opens the search and the map, with the tiles and the geocoder never the real ones. */
export async function openHomePicker(page: Page): Promise<void> {
  await stubMapServices(page);
  await page.getByRole('button', { name: OPEN_PICKER }).click();
  await expect(page.getByRole('group', { name: /Mapa para marcar/ })).toBeVisible();
}

/** Opens the picker down to the field of the coordinates. */
export async function openHomeCoordinates(page: Page): Promise<void> {
  await openHomePicker(page);
  await page.getByRole('button', { name: 'Escribir las coordenadas' }).click();
}

/** Searches from a point given by its coordinates, the whole way. */
export async function chooseHomePoint(page: Page, coordinates: string): Promise<void> {
  await openHomeCoordinates(page);
  await page.getByLabel('Coordenadas del punto').fill(coordinates);
  await page.getByRole('button', { name: 'Ir a estas coordenadas' }).click();
  await page.getByRole('button', { name: CONFIRM_POINT }).click();
}
