import { Bone, LoadingRegion } from '@/components/common/skeleton';
import { ErrorState } from '@/components/common/state-views';
import { EndShiftForm } from '@/components/driver/end-shift-form';
import { ShiftTallyView } from '@/components/driver/shift-tally';
import type { Product } from '@/domain/catalog/product';
import type { Shift } from '@/domain/shifts/shift';
import type { Distributor } from '@/domain/tenancy/types';
import { useLiveDriverOrders } from '@/features/orders/use-orders';
import { useShiftTally } from '@/features/shifts/use-shifts';
import { useLastSeen } from '@/lib/use-last-seen';

type EndShiftSectionProps = {
  shift: Shift;
  distributor: Distributor;
  uid: string;
  onEnded: () => void;
};

/**
 * The end of a shift that is out (PLAN 5.5): the order still with the driver is followed live,
 * so the form says at once whether it can be ended (the repository checks again).
 */
export function EndShiftSection({ shift, distributor, uid, onEnded }: EndShiftSectionProps) {
  const carried = useLiveDriverOrders(distributor.id, uid);
  const { data: orders } = useLastSeen(carried, distributor.id);
  return (
    <EndShiftForm
      shift={shift}
      distributorId={distributor.id}
      distributorName={distributor.name}
      uid={uid}
      isCarrying={orders ? orders.length > 0 : null}
      onEnded={onEnded}
    />
  );
}

type TallySectionProps = {
  shift: Shift;
  distributor: Distributor;
  products: readonly Product[] | null;
};

/** The driver's "cuadre" of a shift back at the plant, read from the orders it delivered. */
export function TallySection({ shift, distributor, products }: TallySectionProps) {
  const tally = useShiftTally(distributor.id, shift);
  if (tally.status === 'error') {
    return (
      <ErrorState
        title="No pudimos calcular tu cuadre."
        description="Revisa la señal y vuelve a intentar."
        onRetry={tally.reload}
        error={tally.error}
        className="max-w-2xl rounded-lg"
      />
    );
  }
  if (tally.status !== 'ready') {
    return (
      <LoadingRegion label="Calculando tu cuadre" className="flex max-w-5xl flex-col gap-4">
        <Bone className="h-96 w-full rounded-lg lg:h-72" />
      </LoadingRegion>
    );
  }
  return <ShiftTallyView tally={tally.data} products={products} currency={distributor.currency} />;
}
