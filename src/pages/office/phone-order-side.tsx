import { Bone, LoadingRegion } from '@/components/common/skeleton';
import { PhoneOrderPanel } from '@/components/dispatch/phone-order-panel';
import type { Product } from '@/domain/catalog/product';
import type { Promotion } from '@/domain/pricing/promotion';
import type { Distributor } from '@/domain/tenancy/types';
import { usePromotions } from '@/features/promotions/use-promotions';
import type { PhoneDraft } from '@/features/orders/use-phone-order';

type PhoneOrderSideProps = {
  distributor: Distributor;
  authorUid: string;
  /** The catalogue of the board; null while it loads. */
  products: readonly Product[] | null;
  draft: PhoneDraft;
  onDiscard: () => void;
  onPlaced: (orderId: string) => void;
};

/** Nothing to apply: the promotions could not be read. */
const NO_PROMOTIONS: readonly Promotion[] = [];

/**
 * The phone form with what it prices with: the catalogue of the board and the promotions of the
 * distributor, read only when the form opens (the ones in force apply on their own, marketing
 * D14; PLAN 4.2). If they cannot be read, the call is still taken at list price, with a notice
 * (user 2026-12-13): the form prices and the repository writes with the same empty list, so the
 * total shown is the one saved. Cost: one read per promotion slot in use, plus 1 by the rules.
 */
export function PhoneOrderSide({ products, ...props }: PhoneOrderSideProps) {
  const promotions = usePromotions(props.distributor.id);
  const failed = promotions.status === 'error';
  if (!products || (promotions.status !== 'ready' && !failed)) {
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
      promotions={failed ? NO_PROMOTIONS : promotions.data}
      onPricesChanged={promotions.reload}
      onRetryPromotions={failed ? promotions.reload : undefined}
    />
  );
}
