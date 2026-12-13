import { Bone, LoadingRegion } from '@/components/common/skeleton';
import { ErrorState } from '@/components/common/state-views';
import { PhoneOrderPanel } from '@/components/dispatch/phone-order-panel';
import type { Product } from '@/domain/catalog/product';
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

/**
 * The phone form with what it prices with: the catalogue of the board and the promotions of the
 * distributor, read only when the form opens (the ones in force apply on their own, marketing
 * D14; PLAN 4.2). Cost: one read per promotion slot in use, plus 1 by the rules.
 */
export function PhoneOrderSide({ products, ...props }: PhoneOrderSideProps) {
  const promotions = usePromotions(props.distributor.id);
  if (promotions.status === 'error') {
    return (
      <ErrorState
        title="No pudimos cargar las promociones."
        description="El total del pedido las necesita. Vuelve a intentar en un momento."
        error={promotions.error}
        onRetry={promotions.reload}
      />
    );
  }
  if (!products || promotions.status !== 'ready') {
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
      promotions={promotions.data}
      onPricesChanged={promotions.reload}
    />
  );
}
