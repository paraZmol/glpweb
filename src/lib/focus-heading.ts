// How long the arriving page has to show its heading: a lazy route with its data can take a few
// seconds on a slow phone, and nobody should get the focus thrown at them after that.
export const HEADING_WAIT_MS = 5_000;

const HEADING_SELECTOR = '#contenido h1';

export type Heading = Pick<HTMLElement, 'focus' | 'tabIndex'>;

/** What the wait needs from the page; the browser one is below, tests pass a fake. */
export interface HeadingPage<H extends Heading = Heading> {
  /** The `h1`s of the content area right now, in document order. */
  headings: () => H[];
  /** Calls back on any change of the document; returns what stops listening. */
  onChange: (listener: () => void) => () => void;
  /** Calls back when the person presses a key or touches the screen; returns what stops it. */
  onPersonActs: (listener: () => void) => () => void;
}

/**
 * Waits for the heading of the page that is arriving and gives it the focus. The `h1`s already
 * on screen when it starts belong to the page that is leaving (the page transition keeps it while
 * it fades out): focusing one of them would lose the focus to `<body>` when it unmounts. Gives up
 * after `waitMs` (`HEADING_WAIT_MS` unless the caller knows the page may take longer), or as soon
 * as the person acts (their own focus wins). Returns what stops the wait, for an effect cleanup
 * (navigating again stops it too).
 */
export function focusArrivingHeading<H extends Heading>(
  page: HeadingPage<H>,
  waitMs = HEADING_WAIT_MS,
): () => void {
  const leaving = new Set(page.headings());
  const stops: Array<() => void> = [];
  const stop = () => stops.splice(0).forEach((run) => run());
  const look = () => {
    const heading = page.headings().find((candidate) => !leaving.has(candidate));
    if (!heading) return;
    stop();
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  };
  const timer = setTimeout(stop, waitMs);
  stops.push(() => clearTimeout(timer), page.onChange(look), page.onPersonActs(stop));
  look();
  return stop;
}

function listenTo(types: string[], listener: () => void): () => void {
  types.forEach((type) => document.addEventListener(type, listener, true));
  return () => types.forEach((type) => document.removeEventListener(type, listener, true));
}

const browserPage: HeadingPage<HTMLElement> = {
  headings: () => [...document.querySelectorAll<HTMLElement>(HEADING_SELECTOR)],
  onChange: (listener) => {
    const observer = new MutationObserver(listener);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  },
  onPersonActs: (listener) => listenTo(['keydown', 'pointerdown'], listener),
};

/**
 * Moves the keyboard and the screen reader to the heading of the page that is arriving (a route
 * change moves none by itself). Call it right after the route changes; `waitMs` for a page that
 * the person is known to be waiting for, on a screen that says so (the panel after joining).
 */
export function focusHeadingWhenShown(waitMs = HEADING_WAIT_MS): () => void {
  return focusArrivingHeading(browserPage, waitMs);
}
