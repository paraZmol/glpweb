// The range the seed leaves with figures (six earlier days of finished orders of A, PLAN 8.1),
// and how a person picks it on /central/reportes, shared by the quality specs of the reports.
import type { Page } from '@playwright/test';

const MS_PER_DAY = 86_400_000;
const PERU_OFFSET_MS = -5 * 3_600_000;

/** The day `daysAgo` days before today in Peru, `AAAA-MM-DD`. */
export const peruDay = (daysAgo: number) =>
  new Date(Date.now() + PERU_OFFSET_MS - daysAgo * MS_PER_DAY).toISOString().slice(0, 10);

export const SEED_FROM = peruDay(6);
export const SEED_TO = peruDay(1);

/** Picks the seeded range with the mouse and waits until its figures are on the screen. */
export async function openSeedRange(page: Page): Promise<void> {
  await page.getByRole('radio', { name: 'Otras fechas' }).click();
  await page.getByLabel('Desde').fill(SEED_FROM);
  await page.getByLabel('Hasta').fill(SEED_TO);
  await page.getByRole('button', { name: 'Ver el reporte de estas fechas' }).click();
  await page
    .getByRole('main')
    .getByRole('listitem')
    .filter({ hasText: 'Pedidos' })
    .first()
    .waitFor();
  await page.getByText(/^Leído/).waitFor();
}
