// The range the seed leaves with figures (six earlier days of finished orders of A, PLAN 8.1),
// and how a person picks it on /central/reportes, shared by the report specs.
//
// The days are read from the orders the seed wrote, never recomputed from the clock: the seed
// may run before midnight in Peru and the tests after it (CI, 2026-12-17), and then "six days ago
// to yesterday" would be another range, with the seed's own today and the orders other tests
// make in it. Nothing else writes orders into those earlier days.
import type { Page } from '@playwright/test';
import { SEED_DISTRIBUTORS, SEED_HISTORY_A } from '../../seed/data';
import { readDocument } from './emulator-admin';

const PERU_OFFSET_MS = -5 * 3_600_000;
const MS_PER_DAY = 86_400_000;

/** The day in Peru of an instant, `AAAA-MM-DD`. */
export const peruDayOf = (instant: Date) =>
  new Date(instant.getTime() + PERU_OFFSET_MS).toISOString().slice(0, 10);

/** The day `daysAgo` days before today in Peru: only for ranges relative to now (future, long). */
export const peruDay = (daysAgo: number) => peruDayOf(new Date(Date.now() - daysAgo * MS_PER_DAY));

export interface SeedRange {
  from: string;
  to: string;
}

async function dayOfSeedOrder(orderId: string): Promise<string> {
  const path = `distributors/${SEED_DISTRIBUTORS.a.id}/orders/${orderId}`;
  const order = await readDocument(path);
  const createdAt = order?.createdAt;
  if (typeof createdAt !== 'string') throw new Error(`The seed left no ${path}`);
  return peruDayOf(new Date(createdAt));
}

let cached: Promise<SeedRange> | null = null;

/** The first and the last day of the seeded history, as the seed wrote them. */
export function seedHistoryRange(): Promise<SeedRange> {
  if (!cached) {
    const byAge = [...SEED_HISTORY_A].sort(
      (a, b) => (a.history?.daysAgo ?? 0) - (b.history?.daysAgo ?? 0),
    );
    const newest = byAge[0];
    const oldest = byAge[byAge.length - 1];
    if (!newest || !oldest) throw new Error('The seed has no history');
    cached = Promise.all([dayOfSeedOrder(oldest.id), dayOfSeedOrder(newest.id)]).then(
      ([from, to]) => ({ from, to }),
    );
  }
  return cached;
}

/** Picks the seeded range with the mouse and waits until its figures are on the screen. */
export async function openSeedRange(page: Page): Promise<SeedRange> {
  const seeded = await seedHistoryRange();
  await page.getByRole('radio', { name: 'Otras fechas' }).click();
  await page.getByLabel('Desde').fill(seeded.from);
  await page.getByLabel('Hasta').fill(seeded.to);
  await page.getByRole('button', { name: 'Ver el reporte de estas fechas' }).click();
  await page
    .getByRole('main')
    .getByRole('listitem')
    .filter({ hasText: 'Pedidos' })
    .first()
    .waitFor();
  await page.getByText(/^Leído/).waitFor();
  return seeded;
}
