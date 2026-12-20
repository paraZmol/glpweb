// What a person would hear, feel and read of a notice (PLAN 7.4), written down by the page itself:
// a test browser has neither speaker nor motor.
import type { Page } from '@playwright/test';

export interface Noticed {
  vibrations: number;
  /** Notes played: each notice has two. */
  notes: number;
  /** Text of each toast that came up, in order. */
  toasts: string[];
}

/** Starts writing down; call before the page opens its screen. A reload starts from zero. */
export async function spyNotices(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const noticed = { vibrations: 0, notes: 0, toasts: [] as string[] };
    (window as unknown as { hornillaNoticed: typeof noticed }).hornillaNoticed = noticed;
    navigator.vibrate = () => {
      noticed.vibrations += 1;
      return true;
    };
    const param = { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} };
    class SilentAudioContext {
      currentTime = 0;
      destination = {};
      resume = () => Promise.resolve();
      suspend = () => Promise.resolve();
      createGain = () => ({ gain: param, connect: (next: unknown) => next });
      createOscillator = () => ({
        frequency: { value: 0 },
        connect: (next: unknown) => next,
        start: () => (noticed.notes += 1),
        stop() {},
      });
    }
    window.AudioContext = SilentAudioContext as unknown as typeof AudioContext;
    const known = new WeakSet<Element>();
    new MutationObserver(() => {
      for (const toast of document.querySelectorAll('[data-sonner-toast]')) {
        if (known.has(toast)) continue;
        known.add(toast);
        noticed.toasts.push(toast.textContent ?? '');
      }
    }).observe(document, { childList: true, subtree: true });
  });
}

export function noticedBy(page: Page): Promise<Noticed> {
  return page.evaluate(() => (window as unknown as { hornillaNoticed: Noticed }).hornillaNoticed);
}

/** A real touch on the title: browsers allow no sound or vibration before one. */
export async function touchScreen(page: Page): Promise<void> {
  await page.getByRole('heading', { level: 1 }).click();
}
