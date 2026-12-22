import { useReducedMotion } from 'motion/react';
import { useEffect, useRef } from 'react';
import type { RememberedLocation } from '@/lib/last-location';

/**
 * Once the person chooses a point, the list of who reaches it comes into view (ux-reviewer,
 * 2026-12-22: on a desktop "Llegan a tu punto" stayed at the bottom edge). The point remembered
 * from the last visit moves nothing, and neither does forgetting it.
 */
export function useRevealResults(location: RememberedLocation | null, targetId: string): void {
  const isReduced = useReducedMotion() ?? false;
  const shown = useRef(location);
  useEffect(() => {
    if (shown.current === location) return;
    shown.current = location;
    if (location === null) return;
    const behavior = isReduced ? 'auto' : 'smooth';
    document.getElementById(targetId)?.scrollIntoView({ block: 'start', behavior });
  }, [location, targetId, isReduced]);
}
