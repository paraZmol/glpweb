// The first date or number the page formats in Spanish loads the language data of the browser's
// Intl: close to 100 ms on a phone with a slow CPU, inside whichever render needs it first (the
// report, a list of orders). Done once when the page is idle, that render does not pay for it.

const LOCALE = 'es-PE';
/** If the page never goes idle, it is done anyway after this long. */
const LATEST_MS = 2_000;

function warmUp(): void {
  new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(0);
  (0).toLocaleString(LOCALE);
}

/** Loads the Spanish formats of `Intl` in a task of its own, when the page has a free moment. */
export function warmIntlWhenIdle(): void {
  if (typeof window === 'undefined') return;
  if ('requestIdleCallback' in window) window.requestIdleCallback(warmUp, { timeout: LATEST_MS });
  else setTimeout(warmUp, 0);
}
