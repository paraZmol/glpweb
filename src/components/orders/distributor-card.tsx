import { formatPhone } from '@/domain/tenancy/contact-links';
import type { PublicDistributor } from '@/domain/tenancy/types';
import { ContactActions } from '@/components/distributor/contact-actions';
import { ComplaintsNotice } from './complaints-notice';

/**
 * Who sells and delivers the order, with the way to reach them and where to complain
 * (docs/legal/avisos-pedidos.md §2). Read from the distributor's current page.
 */
export function DistributorCard({ distributor }: { distributor: PublicDistributor }) {
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="text-xl font-extrabold wrap-anywhere">{distributor.name}</h2>
        <p className="text-muted-foreground tabular-nums">
          {formatPhone(distributor.contactPhone)}
        </p>
      </div>
      <ContactActions distributor={distributor} emphasis="line" className="lg:max-w-md" />
      <div className="text-[0.9375rem] text-muted-foreground">
        <ComplaintsNotice distributor={distributor} />
      </div>
    </div>
  );
}
