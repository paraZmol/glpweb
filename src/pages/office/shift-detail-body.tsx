import { InlineAlert } from '@/components/common/inline-alert';
import { Bone, LoadingRegion } from '@/components/common/skeleton';
import { ErrorState } from '@/components/common/state-views';
import { SettlementForm } from '@/components/dispatch/settlement-form';
import { SettlementView } from '@/components/dispatch/settlement-view';
import type { Shift } from '@/domain/shifts/shift';
import { OfflineError } from '@/domain/tenancy/errors';
import { useCatalog } from '@/features/catalog/use-catalog';
import { CLOSED_FOR_DISPATCHER, CLOSING_FOR_DISPATCHER } from '@/features/shifts/settlement-copy';
import type { ShiftActor } from '@/features/shifts/shift-actions';
import { SHIFT_STATUS_LABELS } from '@/features/shifts/shift-messages';
import {
  useShiftSettlement,
  useShiftTally,
  useVehicleOdometer,
} from '@/features/shifts/use-shifts';
import { useLastReady } from '@/lib/use-last-ready';

export function SettlementSkeleton() {
  return (
    <LoadingRegion
      label="Cargando la liquidación"
      className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_25rem]"
    >
      <Bone className="h-96 rounded-lg" />
      <Bone className="h-80 rounded-lg" />
    </LoadingRegion>
  );
}

type ShiftDetailBodyProps = {
  distributorId: string;
  currency: string;
  shift: Shift;
  actor: ShiftActor;
  isWritable: boolean;
  onSettled: () => void;
};

const failureText = (error: unknown) =>
  error instanceof OfflineError
    ? 'Para ver la jornada necesitas internet. Vuelve a intentar cuando regrese la señal.'
    : 'Algo falló de nuestro lado o en la conexión. Vuelve a intentar en un momento.';

/**
 * What the office does with one shift (PLAN 5.5): the owner settles one that came back, or reads
 * its settlement once closed. The dispatcher never reads the cash, the tally nor the settlement
 * (glp-domain §6.14): it is told where the shift stands and who settles it.
 */
export function ShiftDetailBody(props: ShiftDetailBodyProps) {
  const { distributorId: d, shift, actor } = props;
  const isOwner = actor.role === 'owner';
  const settles = isOwner && shift.status === 'closing';
  const reads = isOwner && shift.status === 'closed';
  const tally = useShiftTally(settles ? d : null, settles ? shift : null);
  const settlement = useShiftSettlement(reads ? d : null, reads ? shift.id : null);
  // Only to name the km in the form: the repository reads it again in its transaction.
  const odometer = useVehicleOdometer(settles ? d : null, settles ? shift.vehicle.vehicleId : null);
  const catalog = useCatalog(isOwner ? d : null);
  const products = useLastReady(catalog, d).data;

  if (!isOwner) {
    const text =
      shift.status === 'closing'
        ? CLOSING_FOR_DISPATCHER
        : shift.status === 'closed'
          ? CLOSED_FOR_DISPATCHER
          : `Esta jornada está ${SHIFT_STATUS_LABELS[shift.status].toLowerCase()}.`;
    return <InlineAlert tone="info">{text}</InlineAlert>;
  }
  if (!settles && !reads) {
    return (
      <InlineAlert tone="info">
        Esta jornada está {SHIFT_STATUS_LABELS[shift.status].toLowerCase()}: se liquida cuando quien
        reparte la termina.
      </InlineAlert>
    );
  }
  const source = settles ? tally : settlement;
  const failed = [source, catalog].find((resource) => resource.status === 'error');
  if (failed?.status === 'error') {
    return (
      <ErrorState
        title="No pudimos cargar la liquidación."
        description={failureText(failed.error)}
        onRetry={() => {
          source.reload();
          catalog.reload();
        }}
        className="rounded-lg"
      />
    );
  }
  if (settles && tally.status === 'ready' && products) {
    return (
      <SettlementForm
        distributorId={d}
        shift={shift}
        tally={tally.data}
        actor={actor}
        products={products}
        currency={props.currency}
        canSettle={props.isWritable}
        vehicleLastKm={odometer.status === 'ready' ? odometer.data : null}
        onSettled={props.onSettled}
      />
    );
  }
  if (reads && settlement.status === 'ready' && products) {
    return settlement.data ? (
      <SettlementView settlement={settlement.data} products={products} currency={props.currency} />
    ) : (
      <InlineAlert tone="info">Esta jornada se cerró sin una liquidación registrada.</InlineAlert>
    );
  }
  return <SettlementSkeleton />;
}
