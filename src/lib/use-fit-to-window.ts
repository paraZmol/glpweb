import { type RefCallback, useCallback } from 'react';
import { DESKTOP_QUERY } from './use-media-query';

/** The room left under a panel that ends at the bottom of the window. */
const BOTTOM_GAP_PX = 8;

/**
 * A side panel that scrolls on its own (desktop) and is pinned to the top only once the page
 * scrolls: before that it starts lower, and a CSS height of the whole window would leave its foot
 * (where "Guardar" is pinned) under the bottom edge. This keeps it ending at the bottom of the
 * window wherever its top is. Only on desktop; on a phone the page scrolls as usual. A callback
 * ref: a panel mounted again (another key) is fitted at once.
 */
export function useFitToWindow<T extends HTMLElement>(): RefCallback<T> {
  return useCallback((panel: T | null) => {
    if (!panel) return undefined;
    const media = window.matchMedia(DESKTOP_QUERY);
    let frame = 0;
    const fit = () => {
      frame = 0;
      if (!media.matches) {
        panel.style.maxHeight = '';
        return;
      }
      const top = Math.max(panel.getBoundingClientRect().top, 0);
      panel.style.maxHeight = `${Math.round(window.innerHeight - top - BOTTOM_GAP_PX)}px`;
    };
    const ask = () => {
      if (frame === 0) frame = requestAnimationFrame(fit);
    };
    fit();
    window.addEventListener('scroll', ask, { passive: true });
    window.addEventListener('resize', ask);
    media.addEventListener('change', ask);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', ask);
      window.removeEventListener('resize', ask);
      media.removeEventListener('change', ask);
    };
  }, []);
}
