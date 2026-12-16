// Axe on the screen on show at the four looks of the project (390 and 1440 px, light and dark),
// shared by the quality specs of the driver, the office and the customer screens.
import { AxeBuilder } from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import { DESKTOP, PHONE } from './actors';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];
const LOOKS = [
  { name: 'phone, light', size: PHONE.viewport, scheme: 'light' },
  { name: 'phone, dark', size: PHONE.viewport, scheme: 'dark' },
  { name: 'desktop, light', size: DESKTOP.viewport, scheme: 'light' },
  { name: 'desktop, dark', size: DESKTOP.viewport, scheme: 'dark' },
] as const;

/** Any WCAG 2.2 A/AA or best-practice violation fails, at every size and scheme. */
export async function expectNoViolationsEverywhere(page: Page, what: string): Promise<void> {
  for (const { name, size, scheme } of LOOKS) {
    await page.setViewportSize(size);
    await page.emulateMedia({ colorScheme: scheme });
    // The navigation recolours itself with a transition: measure it once it has settled.
    await page.waitForTimeout(600);
    const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    expect(
      violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target).join(' | ')}`),
      `axe violations, ${what}, ${name}`,
    ).toEqual([]);
  }
}
