import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/common/button';
import { Bone, LoadingRegion } from '@/components/common/skeleton';
import { ErrorState } from '@/components/common/state-views';
import { DRIVER_SECONDARY } from '@/components/driver/shift-pause';
import { SettlementView } from '@/components/driver/settlement-view';
import type { Product } from '@/domain/catalog/product';
import type { Shift } from '@/domain/shifts/shift';
import { DEFAULT_TIMEZONE } from '@/domain/tenancy/constants';
import type { Distributor } from '@/domain/tenancy/types';
import {
  useDriverSettlements,
  useDriverShifts,
  useShiftSettlement,
} from '@/features/shifts/use-shifts';
import { formatDate } from '@/lib/format-date';

const dayOf = (date: Date) => formatDate(date, DEFAULT_TIMEZONE);

function Loading({ label }: { label: string }) {
  return (
    <LoadingRegion label={label} className="flex max-w-5xl flex-col gap-4">
      <Bone className="h-80 w-full rounded-lg lg:h-60" />
    </LoadingRegion>
  );
}

type SettledShiftProps = {
  shift: Shift;
  distributor: Distributor;
  products: readonly Product[] | null;
};

/** The settlement of the driver's latest shift, once the owner closed it (PLAN 5.5, §9.8). */
export function SettledShift({ shift, distributor, products }: SettledShiftProps) {
  const settlement = useShiftSettlement(distributor.id, shift.id);
  if (settlement.status === 'error') {
    return (
      <ErrorState
        title="No pudimos cargar tu liquidación."
        description="Revisa la señal y vuelve a intentar."
        onRetry={settlement.reload}
        error={settlement.error}
        className="max-w-2xl rounded-lg"
      />
    );
  }
  if (settlement.status !== 'ready') return <Loading label="Cargando tu liquidación" />;
  // A shift closed before settlements existed has none: nothing to show.
  if (!settlement.data) return null;
  return (
    <SettlementView
      settlement={settlement.data}
      products={products}
      distributorName={distributor.name}
      currency={distributor.currency}
      dateText={dayOf(shift.createdAt)}
    />
  );
}

type PastSettlementsProps = {
  uid: string;
  distributor: Distributor;
  products: readonly Product[] | null;
  /** The shift already shown above, left out of the list. */
  exceptShiftId: string | null;
};

function PastList({ uid, distributor, products, exceptShiftId }: PastSettlementsProps) {
  const settlements = useDriverSettlements(distributor.id, uid);
  const shifts = useDriverShifts(distributor.id, uid);
  if (settlements.status === 'error') {
    return (
      <ErrorState
        title="No pudimos cargar tus liquidaciones."
        description="Revisa la señal y vuelve a intentar."
        onRetry={settlements.reload}
        error={settlements.error}
        className="max-w-2xl rounded-lg"
      />
    );
  }
  if (settlements.status !== 'ready') return <Loading label="Cargando tus liquidaciones" />;
  const past = settlements.data.filter((each) => each.shiftId !== exceptShiftId);
  if (past.length === 0) return <p className="text-lg">No tienes otras jornadas liquidadas.</p>;
  const startOf = (shiftId: string) =>
    shifts.status === 'ready' ? shifts.data.find((each) => each.id === shiftId)?.createdAt : null;
  return (
    <ul className="flex flex-col gap-4">
      {past.map((settlement) => (
        <li key={settlement.shiftId}>
          <SettlementView
            settlement={settlement}
            products={products}
            distributorName={distributor.name}
            currency={distributor.currency}
            dateText={dayOf(startOf(settlement.shiftId) ?? settlement.settledAt)}
          />
        </li>
      ))}
    </ul>
  );
}

/**
 * The driver's earlier settlements (PLAN §11 2026-10-16: its own history; §9.8), read only when
 * asked: each one costs a read.
 */
export function PastSettlements(props: PastSettlementsProps) {
  const [isOpen, setOpen] = useState(false);
  return (
    <section aria-label="Tus liquidaciones" className="flex max-w-5xl flex-col gap-4">
      <h2 className="text-2xl font-extrabold">Tus liquidaciones.</h2>
      {isOpen ? (
        <PastList {...props} />
      ) : (
        <Button
          variant="line"
          size="lg"
          className={`${DRIVER_SECONDARY} self-start`}
          wraps
          onClick={() => setOpen(true)}
        >
          <ChevronDown aria-hidden="true" />
          Ver mis liquidaciones anteriores
        </Button>
      )}
    </section>
  );
}
