import { Fragment } from 'react';
import { Stagger } from '@/components/motion/stagger';
import { formatMoney } from '@/domain/money/format';
import { onTimePercent } from '@/domain/reports/delivery-stats';
import type { OperationReport } from '@/domain/reports/operations';
import type { SalesReport } from '@/domain/reports/sales';
import { countLabel, minutesLabel, percentLabel } from '@/features/reports/report-copy';
import { cn } from '@/lib/utils';

interface Figure {
  key: string;
  label: string;
  value: string;
  detail: string;
}

function operationFigures(operation: OperationReport): Figure[] {
  const { byStatus, delivery, refillUnits, fullUnits } = operation;
  return [
    {
      key: 'orders',
      label: 'Pedidos',
      value: operation.orders.toLocaleString('es-PE'),
      detail: `${countLabel(byStatus.delivered, 'entregado', 'entregados')} · ${countLabel(byStatus.cancelled, 'cancelado', 'cancelados')}`,
    },
    {
      key: 'units',
      label: 'Balones entregados',
      value: (refillUnits + fullUnits).toLocaleString('es-PE'),
      detail: `${refillUnits.toLocaleString('es-PE')} recarga · ${fullUnits.toLocaleString('es-PE')} completo`,
    },
    {
      key: 'time',
      label: 'Tiempo de entrega',
      value: minutesLabel(delivery.averageMinutes),
      detail:
        delivery.medianMinutes === null
          ? 'Promedio, sin entregas aún'
          : `Promedio · mediana ${minutesLabel(delivery.medianMinutes)}`,
    },
    {
      key: 'onTime',
      label: 'A tiempo',
      value: percentLabel(onTimePercent(delivery)),
      detail: `${delivery.onTime.toLocaleString('es-PE')} de ${countLabel(delivery.delivered, 'entrega', 'entregas')}`,
    },
  ];
}

const salesFigure = (sales: SalesReport): Figure => ({
  key: 'sales',
  label: 'Ventas',
  value: formatMoney(sales.totalCents, sales.currency),
  detail: `${countLabel(sales.delivered, 'pedido entregado', 'pedidos entregados')}`,
});

type ReportFiguresProps = {
  operation: OperationReport;
  /** Null for the dispatcher: that tile does not exist for it (ui-system, "Caja y ventas"). */
  sales: SalesReport | null;
};

/** The headline figures of the range, as a row of tiles (two columns on a phone). */
export function ReportFigures({ operation, sales }: ReportFiguresProps) {
  const figures = [...(sales ? [salesFigure(sales)] : []), ...operationFigures(operation)];
  return (
    <Stagger
      as="ul"
      className={cn(
        'grid grid-cols-2 gap-3 lg:gap-4',
        sales
          ? 'lg:grid-cols-[1.5fr_repeat(4,1fr)] print:grid-cols-3'
          : 'lg:grid-cols-4 print:grid-cols-4',
      )}
      itemClassName={cn(
        'flex',
        sales && 'first:col-span-2 lg:first:col-span-1 print:first:col-span-2',
      )}
    >
      {figures.map((figure, index) => {
        const lead = Boolean(sales) && index === 0;
        return (
          <div
            key={figure.key}
            className={cn(
              'flex w-full flex-col rounded-lg p-4 shadow-card lg:p-5',
              lead
                ? 'bg-foreground text-background print:bg-card print:text-foreground'
                : 'bg-card',
            )}
          >
            <p
              className={cn(
                'text-sm font-semibold',
                lead ? 'text-background/75 print:text-muted-foreground' : 'text-muted-foreground',
              )}
            >
              {figure.label}
            </p>
            <p
              className={cn(
                'mt-1 font-heading text-2xl font-extrabold tabular-nums',
                lead ? 'text-3xl lg:text-4xl' : 'lg:text-[1.75rem]',
              )}
            >
              {figure.value}
            </p>
            <p
              className={cn(
                'mt-1 text-sm tabular-nums',
                lead ? 'text-background/75 print:text-muted-foreground' : 'text-muted-foreground',
              )}
            >
              {figure.detail.split(' · ').map((part, partIndex) => (
                <Fragment key={part}>
                  {partIndex > 0 && ' · '}
                  <span className="whitespace-nowrap">{part}</span>
                </Fragment>
              ))}
            </p>
          </div>
        );
      })}
    </Stagger>
  );
}
