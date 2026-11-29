import { TextLink } from '@/components/common/text-link';
import type { PublicDistributor } from '@/domain/tenancy/types';
import {
  CANCEL_NOTICE,
  dataNotice,
  estimateNotice,
  FULL_NOTICE,
  paymentNotice,
  REFILL_NOTICE,
} from '@/features/orders/order-copy';
import { ROUTES } from '@/lib/routes';
import { ComplaintsNotice } from './complaints-notice';

type OrderNoticesProps = {
  distributor: PublicDistributor;
  hasRefill: boolean;
  hasFull: boolean;
  /** Promised minutes of the chosen address; null until there is one. */
  minutes: number | null;
};

/** The texts of docs/legal/avisos-pedidos.md §1 that stand before the button, as written there. */
export function OrderNotices({ distributor, hasRefill, hasFull, minutes }: OrderNoticesProps) {
  const { name } = distributor;
  return (
    <ul className="flex flex-col gap-2.5 text-[0.9375rem] text-muted-foreground">
      <li>{paymentNotice(name)}</li>
      {minutes !== null && <li>{estimateNotice(minutes)}</li>}
      {hasRefill && <li>{REFILL_NOTICE}</li>}
      {hasFull && <li>{FULL_NOTICE}</li>}
      <li>{CANCEL_NOTICE}</li>
      <li>
        {dataNotice(name)} Más en la{' '}
        <TextLink to={ROUTES.privacy} newTab>
          Política de privacidad
        </TextLink>
        .
      </li>
      <li>
        <ComplaintsNotice distributor={distributor} />
      </li>
    </ul>
  );
}
