import { describe, expect, it } from 'vitest';
import { renderStatic, textOf } from '../../../tests/support/render-static';
import { mergeOperation, summarizeOperation } from '../../domain/reports/operations';
import { mergeSales, summarizeSales } from '../../domain/reports/sales';
import { DAY, delivered, order } from '../../domain/reports/test-fixtures';
import type { Report } from '../../features/reports/load-report';
import { ReportBody } from './report-body';

const ORDERS = [
  delivered(20, 'driver-1'),
  delivered(40, 'driver-2', {
    payment: { method: 'yape', amountCents: 5200 },
  }),
  order({ status: 'cancelled', cancellation: { reason: 'noEmptyCylinder' } }),
];
const NAMES = new Map([
  ['driver-1', 'C. Repartidor'],
  ['driver-2', 'O. Repartidora'],
]);
const RANGE = { from: DAY, to: DAY };

function reportOf(orders: typeof ORDERS, withSales: boolean): Report {
  return {
    range: RANGE,
    operation: mergeOperation([summarizeOperation(DAY, orders)]),
    sales: withSales ? mergeSales('PEN', [summarizeSales(DAY, 'PEN', orders)]) : null,
    ratings: { 'driver-1': { count: 2, averageScore: 4.5 } },
    ratingsTruncated: false,
    openDays: [],
    truncatedDays: [],
  };
}

const render = (report: Report, isOwner: boolean) =>
  textOf(
    renderStatic(
      <ReportBody
        report={report}
        driverNames={NAMES}
        isToday={false}
        range={RANGE}
        downloads={
          isOwner
            ? {
                distributorId: 'd',
                role: 'owner',
                currency: 'PEN',
                range: RANGE,
                driverNames: NAMES,
              }
            : null
        }
      />,
    ),
  );

// PLAN 8.1–8.2, §11 2026-12-16 (invariant 14): the owner sees the money, the dispatcher none.
describe('ReportBody', () => {
  it('shows the owner the sales by method, by product, by driver and the CSV buttons', () => {
    const text = render(reportOf(ORDERS, true), true);

    expect(text).toContain('S/ 104.00');
    expect(text).toContain('Ventas por medio de pago');
    expect(text).toContain('Ventas por producto');
    expect(text).toContain('Efectivo');
    expect(text).toContain('Descargar pedidos (CSV)');
    expect(text).toContain('Descargar jornadas (CSV)');
  });

  it('shows the dispatcher the operation without a single amount or download', () => {
    const text = render(reportOf(ORDERS, false), false);

    expect(text).toContain('C. Repartidor');
    expect(text).toContain('Sin balón vacío');
    expect(text).toContain('4,5 (2)');
    expect(text).not.toContain('S/');
    expect(text).not.toContain('Ventas');
    expect(text).not.toContain('CSV');
  });

  // PLAN §11 2026-12-16: both print their own view with the browser (also as PDF).
  it.each([true, false])('offers the print of the report (owner: %s)', (isOwner) => {
    const text = render(reportOf(ORDERS, isOwner), isOwner);

    expect(text).toContain('Imprimir o guardar en PDF');
  });

  it('says how long the deliveries took and how many kept the promise', () => {
    const text = render(reportOf(ORDERS, false), false);

    expect(text).toContain('30 min');
    expect(text).toContain('50 %');
  });

  it('greets a range without orders with an empty state, not with zeros', () => {
    const text = render(reportOf([], false), false);

    expect(text).toContain('No hubo pedidos en estos días.');
    expect(text).not.toContain('Por repartidor');
  });

  it('warns when a day of the range is still open', () => {
    const text = render({ ...reportOf(ORDERS, false), openDays: [DAY] }, false);

    expect(text).toContain('Incluye pedidos en curso');
  });
});
