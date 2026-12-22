import type { Locator } from '@playwright/test';

/**
 * Whether the control is whole inside the screen and nothing lies over it (a bar pinned at the
 * bottom, the edge of the screen): what a finger would hit at its middle, and just inside its
 * top and bottom edges, is the control itself. Read as it is now: nothing is scrolled first.
 */
export function isInPlainView(control: Locator): Promise<boolean> {
  return control.evaluate((element) => {
    const box = element.getBoundingClientRect();
    if (box.top < 0 || box.bottom > window.innerHeight || box.height === 0) return false;
    const x = box.left + box.width / 2;
    const edge = Math.min(4, box.height / 4);
    return [box.top + edge, box.top + box.height / 2, box.bottom - edge].every((y) => {
      const hit = document.elementFromPoint(x, y);
      return hit !== null && element.contains(hit);
    });
  });
}
