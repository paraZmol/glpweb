import { CustomerBook } from '@/components/customer-book/customer-book';
import { BlockedAccountsList } from '@/components/dispatch/blocked-accounts-list';
import { RatingsList } from '@/components/dispatch/ratings-list';
import type { OfficeActor } from '@/features/customers/block-actions';
import type { OrdersTab } from './orders-tabs';

type OrdersOtherTabProps = {
  tab: Exclude<OrdersTab, 'orders'>;
  distributor: { id: string; name: string };
  actor: OfficeActor;
  canWrite: boolean;
};

/** The tabs of the orders screen that are not the board: ratings, blocked accounts, the book. */
export function OrdersOtherTab({ tab, distributor, actor, canWrite }: OrdersOtherTabProps) {
  if (tab === 'blocked') {
    return <BlockedAccountsList distributorId={distributor.id} actor={actor} canWrite={canWrite} />;
  }
  if (tab === 'book') {
    return <CustomerBook distributor={distributor} actor={actor} canWrite={canWrite} />;
  }
  return <RatingsList distributorId={distributor.id} readerUid={actor.uid} />;
}
