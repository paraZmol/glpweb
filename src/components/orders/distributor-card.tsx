import { ContactActions } from '@/components/distributor/contact-actions';
import { formatPhone } from '@/domain/tenancy/contact-links';
import type { PublicDistributor } from '@/domain/tenancy/types';
import { UNLISTED_NOTICE } from '@/features/orders/order-copy';
import { ComplaintsNotice } from './complaints-notice';

/**
 * Who sells and delivers the order and the way to reach them (docs/legal/avisos-pedidos.md §2):
 * it stands right under the line of progress, where someone waiting reaches for it.
 */
export function DistributorContact({
  distributor,
  isListed,
}: {
  distributor: PublicDistributor;
  isListed: boolean;
}) {
  if (!isListed) {
    return <p className="border-t pt-6 text-muted-foreground">{UNLISTED_NOTICE}</p>;
  }
  return (
    <div className="flex flex-col gap-4 border-t pt-6">
      <div>
        <h2 className="text-xl font-extrabold wrap-anywhere">{distributor.name}</h2>
        <p className="text-muted-foreground tabular-nums">
          {formatPhone(distributor.contactPhone)}
        </p>
      </div>
      <ContactActions distributor={distributor} emphasis="line" className="lg:max-w-md" />
    </div>
  );
}

/** Where to complain about the order: the distributor's book, Hornilla and Indecopi. */
export function OrderComplaints({
  distributor,
  isListed,
}: {
  distributor: PublicDistributor;
  isListed: boolean;
}) {
  return (
    <div className="text-[0.9375rem] text-muted-foreground">
      <ComplaintsNotice distributor={distributor} isListed={isListed} />
    </div>
  );
}
