import { useState } from 'react';
import { Bone, LoadingRegion } from '@/components/common/skeleton';
import { PhoneOrderPanel } from '@/components/dispatch/phone-order-panel';
import type { Product } from '@/domain/catalog/product';
import type { Promotion } from '@/domain/pricing/promotion';
import type { Distributor } from '@/domain/tenancy/types';
import { usePromotions } from '@/features/promotions/use-promotions';
import type { PhoneDraft } from '@/features/orders/use-phone-order';
import { useLastReady } from '@/lib/use-last-ready';

type PhoneOrderSideProps = {
  distributor: Distributor;
  authorUid: string;
  /** The catalogue of the board; null while it loads. */
  products: readonly Product[] | null;
  draft: PhoneDraft;
  onDiscard: () => void;
  onPlaced: (orderId: string, isCardGone: boolean) => void;
};

/** Nothing to apply: the promotions could not be read. */
const NO_PROMOTIONS: readonly Promotion[] = [];

/**
 * The phone form with what it prices with: the catalogue of the board and the promotions of the
 * distributor, read only when the form opens (the ones in force apply on their own, marketing
 * D14; PLAN 4.2). If they cannot be read, the call is still taken at list price, with a notice
 * (user 2026-12-13): the form prices and the repository writes with the same empty list, so the
 * total shown is the one saved. Coming back to the window reads them again with the form still in
 * place: replacing it would take the focus away in the middle of the call. Cost: one read per promotion slot in use, plus 1 by the rules.
 */
export function PhoneOrderSide({ products, ...props }: PhoneOrderSideProps) {
  const promotions = usePromotions(props.distributor.id);
  const { data: known } = useLastReady(promotions, props.distributor.id);
  const [hasFailed, setHasFailed] = useState(false);
  if (promotions.status === 'error' && !hasFailed) setHasFailed(true);
  if (promotions.status === 'ready' && hasFailed) setHasFailed(false);
  if (!products || (!known && !hasFailed)) {
    return (
      <LoadingRegion label="Cargando los productos" className="flex flex-col gap-3">
        <Bone className="h-12" />
        <Bone className="h-48 rounded-lg" />
      </LoadingRegion>
    );
  }
  return (
    <PhoneOrderPanel
      {...props}
      products={products}
      promotions={hasFailed || !known ? NO_PROMOTIONS : known}
      onPricesChanged={promotions.reload}
      onRetryPromotions={
        hasFailed ? { retry: promotions.reload, busy: promotions.status === 'loading' } : undefined
      }
    />
  );
}
