// A page that replaces another has up to this many frames to show its heading before giving up.
const HEADING_TRIES = 30;

/**
 * Moves the keyboard and the screen reader to the heading of the page that is arriving (a route
 * change moves none by itself). Returns what stops the wait, for an effect cleanup.
 */
export function focusHeadingWhenShown(): () => void {
  let tries = 0;
  let frame = 0;
  const look = () => {
    const heading = document.querySelector<HTMLElement>('#contenido h1');
    if (heading) {
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    } else if (tries++ < HEADING_TRIES) frame = requestAnimationFrame(look);
  };
  frame = requestAnimationFrame(look);
  return () => cancelAnimationFrame(frame);
}
