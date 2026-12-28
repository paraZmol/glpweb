import { useEffect, useRef } from 'react';

/**
 * The amount and the line under it ("Vuelto: …", "no alcanza…") while the amount is written.
 * Where the number pad shrinks the page (the window itself resizes, not only the part that is
 * seen), the line may end up below the bottom bar: on that resize the field and the line are
 * brought as one block between the top (`scroll-padding-top`, clear of the toasts) and the bottom
 * bar (`scroll-padding-bottom`). The line alone went to the bottom edge: when the room of the bar
 * just unpinned was still counted, the field rose under the toasts (CI, 2026-12-28). Browsers that
 * only cover the page with the pad resize nothing here and scroll the field themselves. Put the
 * ref on the block that holds both.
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
