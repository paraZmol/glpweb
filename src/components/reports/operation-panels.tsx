import { Panel } from '@/components/layout/page-header';
import { ORDER_ORIGINS } from '@/domain/orders/order';
import { CANCEL_REASONS } from '@/domain/orders/reasons';
import { ORDER_STATUSES, type OrderStatus } from '@/domain/orders/status';
import type { OperationReport } from '@/domain/reports/operations';
import { OFFICE_STATUS_LABEL } from '@/features/orders/office-copy';
import { CANCEL_REASON_LABELS } from '@/features/orders/order-messages';
import { ORIGIN_LABELS } from '@/features/reports/report-copy';
import { BarList, type BarRow } from './bar-list';

/** Delivered and cancelled always show; a status in progress only when some order is in it. */
const ALWAYS_SHOWN: readonly OrderStatus[] = ['delivered', 'cancelled'];

const countRow = (key: string, label: string, value: number): BarRow => ({
  key,
  label,
  value,
  valueText: value.toLocaleString('es-PE'),
});

function statusRows({ byStatus }: OperationReport): BarRow[] {
  return ORDER_STATUSES.filter((status) => ALWAYS_SHOWN.includes(status) || byStatus[status] > 0)
    .map((status) => countRow(status, OFFICE_STATUS_LABEL[status], byStatus[status]))
    .sort((a, b) => b.value - a.value);
}

export function PanelTitle({ id, children }: { id: string; children: string }) {
  return (
    <h2 id={id} className="text-lg font-bold">
      {children}
    </h2>
  );
}

/** The orders of the range by status and by where they came from (PLAN 8.1). */
export function OrdersPanel({ operation }: { operation: OperationReport }) {
  const origins = ORDER_ORIGINS.map((origin) =>
    countRow(origin, ORIGIN_LABELS[origin], operation.byOrigin[origin]),
  );
  return (
    <Panel dense>
      <section aria-labelledby="pedidos-por-estado">
        <PanelTitle id="pedidos-por-estado">Pedidos por estado</PanelTitle>
        <BarList
          label="Pedidos por estado"
          rows={statusRows(operation)}
          total={operation.orders}
          className="mt-4"
        />
      </section>
      <section aria-labelledby="pedidos-por-origen" className="mt-7">
        <PanelTitle id="pedidos-por-origen">Por dónde llegaron</PanelTitle>
        <BarList
          label="Pedidos por origen"
          rows={origins}
          total={operation.orders}
          className="mt-4"
        />
      </section>
    </Panel>
  );
}

/** Why orders were cancelled, most frequent first; one line when none was. */
export function CancellationsPanel({ operation }: { operation: OperationReport }) {
  const rows = CANCEL_REASONS.filter((reason) => operation.cancelled[reason] > 0)
    .map((reason) => countRow(reason, CANCEL_REASON_LABELS[reason], operation.cancelled[reason]))
    .sort((a, b) => b.value - a.value);
  return (
    <Panel dense>
      <section aria-labelledby="cancelados-por-motivo">
        <PanelTitle id="cancelados-por-motivo">Cancelados por motivo</PanelTitle>
        {rows.length === 0 ? (
          <p className="mt-3 text-muted-foreground">Ningún pedido cancelado en estos días.</p>
        ) : (
          <BarList
            label="Cancelados por motivo"
            rows={rows}
            total={operation.byStatus.cancelled}
            className="mt-4"
          />
        )}
      </section>
    </Panel>
  );
}
