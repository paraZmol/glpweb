import { expect, type Page } from '@playwright/test';

/** The pin of a phone order, by its coordinates (stub the map first: no network, no tiles). */
export async function placePin(page: Page, coordinates = '-12.0464, -77.0428') {
  await page.getByRole('button', { name: 'Escribir las coordenadas' }).click();
  await page.getByLabel('Coordenadas del punto').fill(coordinates);
  await page.getByRole('button', { name: 'Ir a estas coordenadas' }).click();
  await expect(page.getByText(/^Coordenadas: /)).toBeVisible();
}
