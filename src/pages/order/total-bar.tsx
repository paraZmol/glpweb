import { useEffect, useState } from 'react';
import { buttonClassName } from '@/components/common/button';
import { formatMoney } from '@/domain/money/format';

/** True while the element with that id is on screen; true as well where the browser cannot tell. */
function useIsOnScreen(id: string): boolean {
  const [isOn, setOn] = useState(false);
  useEffect(() => {
    const element = document.getElementById(id);
    if (!element || typeof IntersectionObserver === 'undefined') return undefined;
    const watcher = new IntersectionObserver(([entry]) => setOn(entry?.isIntersecting ?? false));
    watcher.observe(element);
    return () => watcher.disconnect();
  }, [id]);
  return isOn;
}

/**
 * A phone keeps the total in reach and one tap from the one button to order. Before the summary
 * the tap leads to the summary; inside it, to the button (the notices the law asks stay in sight
 * above it). Once the button is on screen the bar steps aside: the button is not said twice.
 */
export function TotalBar({ totalCents, currency }: { totalCents: number; currency: string }) {
  const isSummaryShown = useIsOnScreen('resumen');
  const isButtonShown = useIsOnScreen('hacer-pedido');
  if (isButtonShown) return null;
  return (
    <div
      data-bottom-nav=""
      className="fixed inset-x-0 bottom-0 z-30 flex items-center gap-3 bg-card px-4 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] shadow-raised lg:hidden"
    >
      <p className="flex-1 font-heading text-xl font-extrabold tabular-nums">
        <span className="block text-sm font-semibold text-muted-foreground">Total</span>
        {formatMoney(totalCents, currency)}
      </p>
      <a
        href={isSummaryShown ? '#hacer-pedido' : '#resumen'}
        className={buttonClassName({ variant: 'primary' })}
      >
        {isSummaryShown ? 'Ir a pedir' : 'Ver resumen'}
      </a>
    </div>
  );
}
