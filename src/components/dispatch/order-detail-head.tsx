import { ArrowLeft } from 'lucide-react';
import { useEffect, useRef, type RefObject } from 'react';
import { Button } from '@/components/common/button';
import { InlineAlert } from '@/components/common/inline-alert';
import type { Order } from '@/domain/orders/order';
import { describeWait, ageMinutes, isLate, shortOrderId } from '@/features/orders/office-board';
import { ICON_STROKE } from '@/lib/icons';
import { DESKTOP_QUERY } from '@/lib/use-media-query';
import { OrderStatusChip } from './order-status-chip';

type OrderDetailHeadProps = {
  order: Order;
  driverName: string | null;
  now: Date;
  onClose: () => void;
  /** The title, so what opened the order can take the keyboard back to it. */
  titleRef?: RefObject<HTMLHeadingElement | null>;
  /**
   * The order was just registered: its title takes the keyboard left on the page when the phone
   * form went away. Not when the person already moved it (to the notice, say) meanwhile.
   */
  takesFocus?: boolean;
};

/** The top of an open order: its number and state, how long it waits and with whom. */
export function OrderDetailHead({ order, driverName, now, ...props }: OrderDetailHeadProps) {
  const { titleRef, takesFocus = false } = props;
  const headRef = useRef<HTMLDivElement>(null);
  // On a phone the head is brought to the top first, at once (no motion: it answers a tap), so
  // the buttons under it stay clear of the notice and the bottom bar; the title alone may already
  // count as in view, and then focus() would not scroll. It stops below the sticky chrome
  // (`scroll-padding-top` on `html`).
  useEffect(() => {
    // A notice on its way out (sonner keeps it 200 ms after «Entendido») counts as lost too: the
    // title may arrive in that moment, and then the keyboard would fall to the page with it.
    const active = document.activeElement;
    const isFocusLost =
      active === null ||
      active === document.body ||
      active.closest('[data-sonner-toast][data-removed="true"]') !== null;
    if (!takesFocus || !isFocusLost) return;
    if (!window.matchMedia(DESKTOP_QUERY).matches)
      headRef.current?.scrollIntoView({ block: 'start' });
    titleRef?.current?.focus({ preventScroll: true });
  }, [takesFocus, titleRef]);
  return (
    <div ref={headRef} className="flex flex-col gap-2">
      <Button variant="quiet" className="self-start lg:hidden" onClick={props.onClose}>
        <ArrowLeft aria-hidden="true" strokeWidth={ICON_STROKE} />
        Volver al tablero
      </Button>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          ref={titleRef}
          tabIndex={-1}
          className="text-xl font-extrabold tabular-nums outline-none"
        >
          Pedido {shortOrderId(order.id)}
        </h2>
        <OrderStatusChip status={order.status} isLate={isLate(order, now)} />
      </div>
      <p className="text-sm text-muted-foreground tabular-nums">
        {describeWait(ageMinutes(order, now), order.promisedMinutes)}
        {driverName && ` · con ${driverName}`}
      </p>
      {order.outsideCoverage && <InlineAlert tone="info">Fuera de tu zona de reparto.</InlineAlert>}
    </div>
  );
}
