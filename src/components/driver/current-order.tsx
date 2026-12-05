import { Phone } from 'lucide-react';
import type { ReactNode } from 'react';
import { buttonClassName } from '@/components/common/button';
import { Bone, LoadingRegion } from '@/components/common/skeleton';
import { ErrorState } from '@/components/common/state-views';
import type { OrderContact } from '@/domain/orders/contact';
import type { Order } from '@/domain/orders/order';
import { telHref } from '@/domain/tenancy/contact-links';
import type { Distributor } from '@/domain/tenancy/types';
import { CARRYING_LABELS } from '@/features/orders/delivery-steps';
import { ICON_STROKE } from '@/lib/icons';
import type { ReloadableResource } from '@/lib/use-async-resource';
import { AddressBlock } from './address-block';
import { CustomerBlock } from './customer-block';
import { DriverPanel } from './driver-panel';
import { InkTag } from './ink-tag';
import { OrderLines } from './order-lines';

type CurrentOrderProps = {
  order: Order;
  contact: ReloadableResource<OrderContact | null>;
  distributor: Distributor;
  /** The payment, the button and what stands around it (`DeliveryAction`). */
  action: ReactNode;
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
export function CurrentOrder({ order, contact, distributor, action }: CurrentOrderProps) {
  const central = telHref(distributor.contactPhone);
  const data = contact.status === 'ready' ? contact.data : null;
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_34rem] lg:items-start lg:gap-6">
      <DriverPanel label="Pedido en curso" className="flex flex-col gap-6">
        <InkTag className="self-start">Pedido · {CARRYING_LABELS[order.status] ?? ''}</InkTag>
        {contact.status === 'error' ? (
          <ErrorState
            title="No pudimos cargar la dirección."
            description="Revisa la señal y vuelve a intentar."
            onRetry={contact.reload}
            className="rounded-lg border-2 border-foreground shadow-none"
          />
        ) : data ? (
          <>
            <section aria-label="Dirección">
              <AddressBlock address={data.address} />
            </section>
            <section aria-label="Cliente">
              <h2 className={SECTION_TITLE}>Cliente</h2>
              <CustomerBlock contact={data} distributorName={distributor.name} />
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
        {central && (
          <a
            href={central}
            className={buttonClassName({
              variant: 'line',
              size: 'lg',
              className: 'h-14 rounded-lg border-2 border-foreground inset-ring-0',
            })}
          >
            <Phone aria-hidden="true" strokeWidth={ICON_STROKE} />
            ¿Problemas? Llama a la central
          </a>
        )}
      </div>
    </div>
  );
}
