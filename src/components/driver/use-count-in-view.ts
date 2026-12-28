import { useEffect, useRef } from 'react';

/**
 * The line under the amount ("Vuelto: …", "no alcanza…") while the amount is being written. Where
 * the number pad shrinks the page (the window itself resizes, not only the part that is seen),
 * the field may stay in view and the line under it end up below the bottom bar: on that resize the
 * line is brought just above the bar (`scroll-padding-bottom`), the field still over it. Browsers
 * that only cover the page with the pad resize nothing here and scroll the field themselves.
 */
export function useCountInView<T extends HTMLElement>(fieldId: string) {
  const ref = useRef<T>(null);
  useEffect(() => {
    let frame = 0;
    const bring = () => {
      frame = 0;
      if (document.activeElement?.id !== fieldId) return;
      ref.current?.scrollIntoView({ block: 'nearest' });
    };
    const ask = () => {
      if (frame === 0) frame = requestAnimationFrame(bring);
    };
    window.addEventListener('resize', ask);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', ask);
    };
  }, [fieldId]);
  return ref;
}
