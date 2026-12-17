// Quality (testing-strategy §7, CLAUDE.md "free quota"): documents Firestore sends to the page
// when /central/reportes opens and when a range is chosen. PLAN §11 (2026-12-16) promises about
// 60–210 reads for 30 days once the closed days are summarised, and 150 or so for today. The
// count is what the quota bills (tests/e2e/support/firestore-reads.ts). It runs once, under the
// desktop project: the phone asks for the same documents.
import { expect, type Browser, type Page, test } from '@playwright/test';
import { SEED_DISTRIBUTORS, SEED_USERS } from '../../seed/data';
import { deleteDocument } from '../support/emulator-admin';
import { countFirestoreReads, type FirestoreReads } from '../support/firestore-reads';
import { reportMeasure } from '../support/measure';
import { signInAs } from '../support/sign-in';
import { dismissStorageNotice } from '../support/storage-notice';

test.skip(
  process.env.E2E_EMULATORS !== 'true',
  'Needs the seeded emulators: run with E2E_EMULATORS=true',
);
test.skip(({ isMobile }) => isMobile, 'The phone asks for the same documents: it runs once');
// The first look at 30 days stores summaries that the second one reads: they go in this order.
test.describe.configure({ mode: 'serial' });
test.slow();

const MS_PER_DAY = 86_400_000;
const PERU_OFFSET_MS = -5 * 3_600_000;
const OBSERVATION_MS = 5_000;

/**
 * What seeded A may hold today besides the six seeded days: orders other specs made at the same
 * time count as reads of "Hoy", so the budgets leave room for them. Kept as one number per case.
 */
const BUDGET = {
  /** Shell of the office (member, distributor, control) + staff + today's orders. */
  today: 200,
  /** 30 days with no summary: the 14 seeded orders (+ today's) once, and no summary to read. */
  thirtyFirst: 260,
  /** PLAN §11: 60–210 once summarised (31 + 31 summaries, today's orders, ratings, shell). */
  thirtySecond: 210,
  /** The dispatcher reads only the operation summaries: about half. */
  thirtySecondDispatcher: 150,
} as const;

const peruDay = (daysAgo: number) =>
  new Date(Date.now() + PERU_OFFSET_MS - daysAgo * MS_PER_DAY).toISOString().slice(0, 10);

/** Forgets the stored summaries of the last 40 days, so the next look computes them again. */
async function forgetSummaries(): Promise<void> {
  const base = `distributors/${SEED_DISTRIBUTORS.a.id}`;
  for (let daysAgo = 0; daysAgo <= 40; daysAgo++) {
    await deleteDocument(`${base}/dailyOps/${peruDay(daysAgo)}`);
    await deleteDocument(`${base}/dailySales/${peruDay(daysAgo)}`);
  }
}

async function openCold(
  browser: Browser,
  user: keyof typeof SEED_USERS,
): Promise<{ page: Page; reads: FirestoreReads; close: () => Promise<void> }> {
  const signedIn = await browser.newContext();
  await dismissStorageNotice(signedIn);
  await signInAs(await signedIn.newPage(), SEED_USERS[user], '/central');
  const state = await signedIn.storageState({ indexedDB: true });
  await signedIn.close();
  const context = await browser.newContext({ storageState: state });
  const page = await context.newPage();
  const reads = await countFirestoreReads(page);
  await page.goto('/central/reportes');
  return { page, reads, close: () => context.close() };
}

async function hasLoaded(page: Page, reads: FirestoreReads): Promise<void> {
  await expect(page.getByRole('heading', { level: 1, name: 'Reportes.' })).toBeVisible();
  await expect(page.getByText(/^Leído/)).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: /^Cargando/ })).toHaveCount(0);
  await expect.poll(() => reads.unansweredQueries()).toBe(0);
}

/** Documents read by `what` (relative to the counter now), plus what each collection gave. */
async function measure(
  reads: FirestoreReads,
  what: () => Promise<void>,
  skip = true,
): Promise<{ total: number; by: Record<string, number> }> {
  const before = skip ? (await reads.documentNames()).length : 0;
  await what();
  const names = (await reads.documentNames()).slice(before);
  const by: Record<string, number> = {};
  for (const name of names) {
    const key = name
      .split('/')
      .filter((_, index) => index % 2 === 0)
      .join('/');
    by[key] = (by[key] ?? 0) + 1;
  }
  return { total: names.length, by };
}

const describe = (by: Record<string, number>) =>
  Object.entries(by)
    .map(([key, count]) => `${key} ${count}`)
    .join(', ');

test('the owner: today, then 30 days with nothing summarised, then 30 days summarised', async ({
  browser,
}, testInfo) => {
  await forgetSummaries();
  const { page, reads, close } = await openCold(browser, 'ownerA');
  await hasLoaded(page, reads);
  const today = await measure(reads, async () => {}, false);
  const total = await reads.total();
  expect(total).toBe(today.total);

  // Left open and untouched: nothing may keep reading (the report is never listened to).
  await page.waitForTimeout(OBSERVATION_MS);
  expect(await reads.total(), 'nothing arrives while the report stays open').toBe(total);

  const first = await measure(reads, async () => {
    await page.getByRole('radio', { name: '30 días' }).click();
    await expect(page.getByText(/^Leído/)).toBeVisible();
    await expect.poll(() => reads.unansweredQueries()).toBe(0);
    await page.waitForTimeout(1_000);
  });
  await page.waitForTimeout(OBSERVATION_MS);
  await close();

  const again = await openCold(browser, 'ownerA');
  await hasLoaded(again.page, again.reads);
  const second = await measure(again.reads, async () => {
    await again.page.getByRole('radio', { name: '30 días' }).click();
    await expect(again.page.getByText(/^Leído/)).toBeVisible();
    await expect.poll(() => again.reads.unansweredQueries()).toBe(0);
    await again.page.waitForTimeout(1_000);
  });
  await again.close();

  reportMeasure(
    testInfo,
    'reads',
    `owner: opening on Hoy ${today.total} (${describe(today.by)}); 30 days, nothing summarised ${first.total} (${describe(first.by)}); 30 days summarised ${second.total} (${describe(second.by)})`,
  );
  expect(today.total).toBeLessThanOrEqual(BUDGET.today);
  expect(first.total).toBeLessThanOrEqual(BUDGET.thirtyFirst);
  expect(second.total).toBeLessThanOrEqual(BUDGET.thirtySecond);
  // Summaries pay off from two orders a day: with the sparse seed (14 orders in 30 days) reading
  // 58 summaries costs more than computing them, which is why that is not asserted here.
  expect(first.by['distributors/orders'], 'closed days are computed from orders').toBeGreaterThan(
    0,
  );
  expect(
    second.by['distributors/orders'] ?? 0,
    'summarised days read no order',
  ).toBeLessThanOrEqual(today.total);
});

test('the dispatcher: 30 days summarised reads only the operation', async ({
  browser,
}, testInfo) => {
  const { page, reads, close } = await openCold(browser, 'dispatcherA');
  await hasLoaded(page, reads);
  const result = await measure(reads, async () => {
    await page.getByRole('radio', { name: '30 días' }).click();
    await expect(page.getByText(/^Leído/)).toBeVisible();
    await expect.poll(() => reads.unansweredQueries()).toBe(0);
    await page.waitForTimeout(1_000);
  });
  const names = await reads.documentNames();
  await close();
  reportMeasure(testInfo, 'reads', `dispatcher: 30 days ${result.total} (${describe(result.by)})`);
  expect(names.filter((name) => name.includes('/dailySales/'))).toEqual([]);
  expect(result.total).toBeLessThanOrEqual(BUDGET.thirtySecondDispatcher);
});
