import { useReducedMotion } from 'motion/react';
import { type ReactNode, useEffect, useRef } from 'react';
import { Bone, LoadingRegion } from '@/components/common/skeleton';
import { ErrorState } from '@/components/common/state-views';
import type { OrderContact } from '@/domain/orders/contact';
import type { Order } from '@/domain/orders/order';
import type { GeoPoint } from '@/domain/geo/distance';
import type { Distributor } from '@/domain/tenancy/types';
import { CARRYING_LABELS } from '@/features/orders/delivery-steps';
import { CONTACT_TOOLS_NOTICE, CONTACT_USE_NOTICE } from '@/features/orders/driver-contact-copy';
import type { ReloadableResource } from '@/lib/use-async-resource';
import { DESKTOP_QUERY } from '@/lib/use-media-query';
import { AddressBlock } from './address-block';
import { CallCentral } from './call-central';
import { CustomerBlock } from './customer-block';
import { DoorSection } from './door-section';
import { DriverPanel } from './driver-panel';
import { InkTag } from './ink-tag';
import { OrderLines } from './order-lines';
import { useStepFocus } from './use-step-focus';

type CurrentOrderProps = {
  order: Order;
  contact: ReloadableResource<OrderContact | null>;
  distributor: Distributor;
  /** The payment, the button and what stands around it (`DeliveryAction`). */
  action: ReactNode;
  /** The point saved at this door in the book of customers (phone orders only, PLAN 4.9). */
  savedPoint?: GeoPoint | null;
  /** "Estoy en la puerta: guardar este punto", when it is offered (`DoorPoint`): first of all. */
  door?: ReactNode;
  /** The order was just accepted on this screen: its step takes the focus the list let go of. */
  takesFocus?: boolean;
};

const SECTION_TITLE = 'mb-3 text-lg font-bold text-muted-foreground';

function ContactSkeleton() {
  return (
    <LoadingRegion label="Cargando la dirección" className="flex flex-col gap-3">
      <Bone className="h-24 w-full" />
      <Bone className="h-14 w-full rounded-lg" />
    </LoadingRegion>
  );
}

/**
 * The order the driver carries (PLAN 4.5): the address and the customer now that it is theirs,
 * what to hand over, and the one button. Phone: one column with the button pinned at the
 * bottom. Desktop: details on the left, the button and the payment on the right.
 */
export function CurrentOrder(props: CurrentOrderProps) {
  const {
    order,
    contact,
    distributor,
    action,
    savedPoint = null,
    door,
    takesFocus = false,
  } = props;
  const data = contact.status === 'ready' ? contact.data : null;
  const panelRef = useRef<HTMLElement>(null);
  const isReduced = useReducedMotion() ?? false;
  const stepRef = useStepFocus<HTMLSpanElement>(order.status, takesFocus);
  // Phone: the order taken (maybe from low in the list) and each step after it start from the top
  // of the order, so at the door "Estoy en la puerta" is in view over the bar of "Entregado".
  useEffect(() => {
    const panel = panelRef.current;
    if (!panel || window.matchMedia(DESKTOP_QUERY).matches) return;
    // By hand: the page's scroll padding is for the public header, which this area has not. The
    // margin keeps the step, which takes the focus, clear of the toasts of the step (over the top
    // bar), and shows the line of "Actualizar" above it whole, not cut by the edge.
    const margin = parseFloat(getComputedStyle(panel).scrollMarginTop) || 0;
    const top = panel.getBoundingClientRect().top + window.scrollY - margin;
    window.scrollTo({ top, behavior: isReduced ? 'auto' : 'smooth' });
    // Only when the step changes.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [order.status]);
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_34rem] lg:items-start lg:gap-6">
      <DriverPanel
        ref={panelRef}
        label="Pedido en curso"
        className="flex scroll-mt-[max(calc(var(--top-inset)+0.75rem),5.25rem)] flex-col gap-6"
      >
        <InkTag ref={stepRef} tabIndex={-1} className="self-start">
          Pedido · {CARRYING_LABELS[order.status] ?? ''}
        </InkTag>
        {contact.status === 'error' ? (
          <ErrorState
            title="No pudimos cargar la dirección."
            description="Revisa la señal y vuelve a intentar."
            onRetry={contact.reload}
            error={contact.error}
            className="rounded-lg border-2 border-foreground shadow-none"
          />
        ) : data ? (
          <>
            {/* At the door its button comes first: under a long address it fell below the bar of
                "Entregado" on a small phone. The address follows, right under what it is for. */}
            {door && <DoorSection addressLine={data.address.line} door={door} />}
            <section aria-label="Dirección">
              <AddressBlock address={data.address} savedPoint={savedPoint} />
            </section>
            <section aria-label="Cliente">
              <h2 className={SECTION_TITLE}>Cliente</h2>
              <CustomerBlock contact={data} distributorName={distributor.name} />
              <div className="mt-4 flex flex-col gap-1 text-base text-muted-foreground">
                <p>{CONTACT_USE_NOTICE}</p>
                <p>{CONTACT_TOOLS_NOTICE}</p>
              </div>
            </section>
          </>
        ) : (
          <ContactSkeleton />
        )}
        <section aria-label="Productos">
          <h2 className={SECTION_TITLE}>Lo que entregas</h2>
          <OrderLines order={order} />
        </section>
      </DriverPanel>
      {/* Phone: the pieces join the grid, so the button can stay pinned while the order scrolls. */}
      <div className="contents lg:flex lg:flex-col lg:gap-5 lg:sticky lg:top-[calc(var(--top-inset)+1.5rem)]">
        {action}
        <CallCentral phone={distributor.contactPhone} label="¿Problemas? Llama a la central" />
      </div>
    </div>
  );
}
