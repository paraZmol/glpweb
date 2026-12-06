// Quality (testing-strategy §7): axe on the customer following an order that is still alive
// (PLAN 4.2), at 390 and 1440 px, light and dark. The delivered order is covered by axe.spec.ts.
import { AxeBuilder } from '@axe-core/playwright';
import { expect } from '@playwright/test';
import { DESKTOP, PHONE, runOncePerActorDevices, test } from '../support/actors';
import { SEED_ORDER_IDS } from '../../seed/data';

test.skip(
  process.env.E2E_EMULATORS !== 'true' || process.env.E2E_ORDERS === 'closed',
  'Needs the seeded emulators with ordering open: run with E2E_EMULATORS=true',
);
runOncePerActorDevices();

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];
const LOOKS = [
  { name: 'phone, light', size: PHONE.viewport, scheme: 'light' },
  { name: 'phone, dark', size: PHONE.viewport, scheme: 'dark' },
  { name: 'desktop, light', size: DESKTOP.viewport, scheme: 'light' },
  { name: 'desktop, dark', size: DESKTOP.viewport, scheme: 'dark' },
] as const;

test('the order the customer follows, still waiting for a driver', async ({ actors }) => {
  const { page } = await actors.openSeed('customer');
  await page.goto(`/pedidos/${SEED_ORDER_IDS.pendingB}?d=gas-demo-sur`);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Esperando repartidor.' }),
  ).toBeVisible();
  for (const { name, size, scheme } of LOOKS) {
    await page.setViewportSize(size);
    await page.emulateMedia({ colorScheme: scheme });
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    expect(
      violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target).join(' | ')}`),
      `axe violations, ${name}`,
    ).toEqual([]);
  }
});
