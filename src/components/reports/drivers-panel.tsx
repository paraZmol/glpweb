import { Panel } from '@/components/layout/page-header';
import type { DriverRow } from '@/features/reports/driver-rows';
import { DriverCards } from './driver-cards';
import { DriverTable } from './driver-table';
import { PanelTitle } from './operation-panels';

/** What each column means, in the words of the table (ux-reviewer, 2026-12-16). */
const TERMS = [
  ['Promedio', 'desde que entra el pedido hasta que se entrega.'],
  ['Típico', 'la mitad de las entregas tardó menos que eso.'],
  ['A tiempo', 'dentro de los minutos prometidos al cliente.'],
  ['Calificación', 'lo que dieron los clientes, de 1 a 5.'],
] as const;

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
        <PanelTitle id="por-repartidor">Por persona de reparto</PanelTitle>
        <ul className="mt-2 flex list-disc flex-col gap-0.5 pl-5 text-sm text-muted-foreground">
          {TERMS.map(([term, meaning]) => (
            <li key={term}>
              <span className="font-semibold text-foreground">{term}:</span> {meaning}
            </li>
          ))}
        </ul>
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
