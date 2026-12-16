import { Bone, LoadingRegion } from '@/components/common/skeleton';
import { EmptyState } from '@/components/common/state-views';
import { ActiveShiftRow } from '@/components/dispatch/active-shift-row';
import { ClosingShiftRow } from '@/components/dispatch/closing-shift-row';
import { ShiftPauseControl } from '@/components/dispatch/shift-pause-control';
import { ShiftRequestCard } from '@/components/dispatch/shift-request-card';
import { Panel } from '@/components/layout/page-header';
import type { Product } from '@/domain/catalog/product';
import type { Order } from '@/domain/orders/order';
import type { Shift } from '@/domain/shifts/shift';
import { isShiftOut } from '@/domain/shifts/status';
import type { PlantStock } from '@/domain/stock/plant-stock';
import type { ShiftActor } from '@/features/shifts/shift-actions';

export function ShiftsSkeleton() {
  return (
    <LoadingRegion label="Cargando las jornadas" className="flex flex-col gap-4">
      <Bone className="h-6 w-48" />
      <Bone className="h-72 rounded-lg" />
    </LoadingRegion>
  );
}

type ShiftsBoardProps = {
  distributorId: string;
  actor: ShiftActor;
  shifts: readonly Shift[];
  orders: readonly Order[];
  products: readonly Product[];
  stock: readonly PlantStock[];
  canDecide: boolean;
  onDecided: (problem?: string) => void;
};

/**
 * The departures that wait for an answer, the drivers that are out with their order (the office
 * pauses or resumes them, PLAN 5.3) and the ones back that wait to be settled (PLAN 5.5).
 */
export function ShiftsBoard(props: ShiftsBoardProps) {
  const { distributorId, actor, shifts, orders, products, stock, canDecide, onDecided } = props;
  const waiting = shifts.filter((shift) => shift.status === 'requested');
  const out = shifts.filter((shift) => isShiftOut(shift.status));
  const closing = shifts.filter((shift) => shift.status === 'closing');
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <section aria-labelledby="por-aprobar" className="flex flex-col gap-3">
        <h2 id="por-aprobar" className="flex items-baseline gap-2 text-lg font-bold">
          Por aprobar
          <span className="text-base font-semibold text-muted-foreground tabular-nums">
            {waiting.length}
          </span>
        </h2>
        {waiting.length === 0 ? (
          <Panel dense>
            <EmptyState
              title="Nadie espera tu aprobación."
              description="Cuando alguien de reparto pida salir, su jornada aparece aquí con la carga que pide."
            />
          </Panel>
        ) : (
          waiting.map((shift) => (
            <ShiftRequestCard
              key={shift.id}
              distributorId={distributorId}
              shift={shift}
              actor={actor}
              products={products}
              stock={stock}
              canDecide={canDecide}
              onDecided={onDecided}
            />
          ))
        )}
      </section>
      <div className="flex flex-col gap-6">
        {closing.length > 0 && (
          <section aria-labelledby="por-liquidar" className="flex flex-col gap-3">
            <h2 id="por-liquidar" className="flex items-baseline gap-2 text-lg font-bold">
              Por liquidar
              <span className="text-base font-semibold text-muted-foreground tabular-nums">
                {closing.length}
              </span>
            </h2>
            <Panel dense>
              <ul className="flex flex-col divide-y">
                {closing.map((shift) => (
                  <ClosingShiftRow key={shift.id} shift={shift} isOwner={actor.role === 'owner'} />
                ))}
              </ul>
            </Panel>
          </section>
        )}
        <section aria-labelledby="en-reparto" className="flex flex-col gap-3">
          <h2 id="en-reparto" className="flex items-baseline gap-2 text-lg font-bold">
            En reparto
            <span className="text-base font-semibold text-muted-foreground tabular-nums">
              {out.length}
            </span>
          </h2>
          <Panel dense>
            {out.length === 0 ? (
              <p className="text-muted-foreground">Nadie salió todavía.</p>
            ) : (
              <ul className="flex flex-col divide-y">
                {out.map((shift) => (
                  <ActiveShiftRow
                    key={shift.id}
                    shift={shift}
                    currentOrder={orders.find((order) => order.id === shift.currentOrderId) ?? null}
                    control={
                      canDecide && (
                        <ShiftPauseControl
                          distributorId={distributorId}
                          shift={shift}
                          actor={actor}
                          onDone={onDecided}
                        />
                      )
                    }
                  />
                ))}
              </ul>
            )}
          </Panel>
        </section>
      </div>
    </div>
  );
}
