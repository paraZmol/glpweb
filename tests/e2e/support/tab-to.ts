import { expect, type Locator, type Page } from '@playwright/test';

const MOST_TABS = 80;

/**
 * Moves the focus FORWARD with Tab, and only Tab, until `target` has it. Returns how many presses
 * it took. Fails when it is not reached (it is unreachable by keyboard, or something traps the
 * focus) and when the focused element has no visible ring. Use it to walk a form the way a person
 * without a mouse does, in the order they would fill it in.
 */
export async function tabTo(page: Page, target: Locator): Promise<number> {
  const element = await target.elementHandle();
  expect(element, 'the element to reach exists').not.toBeNull();
  for (let presses = 0; presses <= MOST_TABS; presses += 1) {
    const isThere = await element!.evaluate((node) => node === document.activeElement);
    if (isThere) {
      const hasRing = await element!.evaluate((node) => {
        const style = getComputedStyle(node);
        const hasOutline =
          style.outlineStyle !== 'none' && Number.parseFloat(style.outlineWidth) > 0;
        return hasOutline || style.boxShadow !== 'none';
      });
      expect(hasRing, 'the focused element shows a ring').toBe(true);
      return presses;
    }
    await page.keyboard.press('Tab');
  }
  throw new Error(`Tab did not reach the element in ${MOST_TABS} presses`);
}

/** Whether `later` comes after `earlier` in the document: the order of the keyboard. */
export async function comesAfter(earlier: Locator, later: Locator): Promise<boolean> {
  const first = await earlier.elementHandle();
  const second = await later.elementHandle();
  return first!.evaluate(
    (a, b) => Boolean(a.compareDocumentPosition(b as Node) & Node.DOCUMENT_POSITION_FOLLOWING),
    second!,
  );
}
