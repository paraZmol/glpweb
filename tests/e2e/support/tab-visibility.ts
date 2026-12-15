// A tab the test can send to the background: the app listens only while it is visible, so this
// is how a flow shows what a person who looks away (or whose phone lags) still sees.
import type { Page } from '@playwright/test';

/** Lets the page report a visibility the test sets; call before the page opens its screen. */
export async function makeLookable(page: Page): Promise<void> {
  await page.addInitScript(() => {
    (window as unknown as { hornillaVisibility: string }).hornillaVisibility = 'visible';
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => (window as unknown as { hornillaVisibility: string }).hornillaVisibility,
    });
  });
}

/** Makes the tab look hidden or visible to the app, as switching to another tab would. */
export async function lookAway(page: Page, state: 'hidden' | 'visible'): Promise<void> {
  await page.evaluate((next) => {
    (window as unknown as { hornillaVisibility: string }).hornillaVisibility = next;
    document.dispatchEvent(new Event('visibilitychange'));
  }, state);
}

/** Reloads the screen as lookable and sends it to the background: it now keeps what it shows. */
export async function freezeScreen(page: Page): Promise<void> {
  await makeLookable(page);
  await page.reload();
}
