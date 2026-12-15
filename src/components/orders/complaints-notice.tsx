import { Flame } from 'lucide-react';
import { OutsideLink } from '@/components/common/outside-link';
import { TextLink } from '@/components/common/text-link';
import { complaintsBookHostOf } from '@/domain/tenancy/complaints-book';
import { formatPhone } from '@/domain/tenancy/contact-links';
import type { PublicDistributor } from '@/domain/tenancy/types';
import {
  complaintsFallback,
  complaintsNotice,
  SAFETY_NOTICE,
  UNLISTED_COMPLAINTS,
} from '@/features/orders/order-copy';
import { ICON_STROKE } from '@/lib/icons';
import { ROUTES } from '@/lib/routes';

/**
 * Where to complain about an order (docs/legal/avisos-pedidos.md §1): the distributor's own
 * book when it gave a link, its phone otherwise, then Hornilla and Indecopi. An unlisted
 * distributor gives no link nor phone: only Hornilla and Indecopi remain.
 */
export function ComplaintsNotice({
  distributor,
  isListed = true,
}: {
  distributor: Pick<PublicDistributor, 'name' | 'complaintsBookUrl' | 'contactPhone'>;
  isListed?: boolean;
}) {
  const { name, complaintsBookUrl, contactPhone } = distributor;
  const platformWays = (
    <>
      avisar a Hornilla (<TextLink to={ROUTES.contact}>Contacto y reclamos</TextLink>) o acudir al
      Indecopi.
    </>
  );
  if (!isListed) {
    return (
      <p>
        {UNLISTED_COMPLAINTS} Puedes {platformWays}
      </p>
    );
  }
  return (
    <p>
      {complaintsNotice(name)}{' '}
      {complaintsBookUrl ? (
        <OutsideLink
          inline
          href={complaintsBookUrl}
          title={complaintsBookHostOf(complaintsBookUrl)}
        >
          Libro de Reclamaciones de {name}
        </OutsideLink>
      ) : (
        <span>{complaintsFallback(formatPhone(contactPhone))}</span>
      )}
      . También puedes {platformWays}
    </p>
  );
}

/** The short fixed text of safety, next to the confirmation and the tracking. */
export function SafetyNotice() {
  return (
    <p className="flex items-start gap-2.5 rounded-lg bg-flame-soft p-3.5 text-[0.9375rem] font-semibold text-flame-text">
      <Flame aria-hidden="true" className="mt-0.5 size-5 shrink-0" strokeWidth={ICON_STROKE} />
      <span>{SAFETY_NOTICE}</span>
    </p>
  );
}
