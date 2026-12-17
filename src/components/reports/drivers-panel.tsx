import { Panel } from '@/components/layout/page-header';
import type { DriverRow } from '@/features/reports/driver-rows';
import { DriverCards } from './driver-cards';
import { DriverTable } from './driver-table';
import { PanelTitle } from './operation-panels';

type DriversPanelProps = {
  rows: readonly DriverRow[];
  /** The distributor's currency when the money is shown (the owner); null otherwise. */
  currency: string | null;
};

/**
 * Deliveries, times, punctuality and rating by driver (PLAN 8.1), plus the sales and the cash
 * each one collected for the owner. A table on a desktop, blocks on a phone.
 */
export function DriversPanel({ rows, currency }: DriversPanelProps) {
  return (
    <Panel dense>
      <section aria-labelledby="por-repartidor">
        <PanelTitle id="por-repartidor">Por repartidor</PanelTitle>
        <p className="mt-1 text-sm text-muted-foreground">
          Tiempo desde que entra el pedido hasta que se entrega. A tiempo: dentro de los minutos
          prometidos al cliente. Nadie ve la calificación de sus propias entregas.
        </p>
        {rows.length === 0 ? (
          <p className="mt-4 text-muted-foreground">Nadie entregó pedidos en estos días.</p>
        ) : (
          <>
            <DriverCards rows={rows} currency={currency} className="mt-4 lg:hidden print:hidden" />
            <div className="mt-2 hidden overflow-x-auto lg:block print:block print:overflow-visible">
              <DriverTable rows={rows} currency={currency} />
            </div>
          </>
        )}
      </section>
    </Panel>
  );
}
