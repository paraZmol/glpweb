import { currencySymbol } from '../../domain/money/format';
import { cylinderCount, type OrderLine } from '../../domain/orders/lines';
import type { Order, OrderOrigin } from '../../domain/orders/order';
import { type CsvCell, csvMoney } from '../../domain/reports/csv';
import { spreadsheetDateTime } from '../../domain/reports/report-day';
import type { ShiftSettlement } from '../../domain/shifts/settlement';
import type { Load, Shift } from '../../domain/shifts/shift';
import { PAYMENT_LABELS } from '../orders/delivery-payment';
import { OFFICE_STATUS_LABEL } from '../orders/office-copy';
import { SALE_MODE_LABEL } from '../orders/order-copy';
import { CANCEL_REASON_LABELS } from '../orders/order-messages';
import { SHIFT_STATUS_LABELS } from '../shifts/shift-messages';

// The rows of the CSV exports (PLAN 8.2, §11 2026-12-16), in the words of the screens. No
// contact of the customer goes out (no name, phone or address): the file leaves Hornilla.

const MS_PER_MINUTE = 60_000;
const YES = 'Sí';
const NO = 'No';

const ORIGIN_LABELS: Record<OrderOrigin, string> = { app: 'App', phone: 'Teléfono' };

const money = (label: string, currency: string) => `${label} (${currencySymbol(currency)})`;
const when = (instant: Date | null) => (instant ? spreadsheetDateTime(instant) : null);

export function orderCsvHeader(currency: string): string[] {
  return [
    'Pedido',
    'Fecha y hora',
    'Origen',
    'Estado',
    'Repartidor',
    'Productos',
    'Balones',
    money('Total', currency),
    money('Descuento', currency),
    'Medio de pago',
    money('Pagó con', currency),
    money('Vuelto', currency),
    'Motivo de cancelación',
    'Fuera de zona',
    'Minutos prometidos',
    'Minutos de entrega',
    'A tiempo',
  ];
}

const lineText = (line: OrderLine) =>
  `${line.quantity} × ${line.name} ${line.brand} (${SALE_MODE_LABEL[line.saleMode]})`;

function deliveryCells(order: Order): CsvCell[] {
  if (order.status !== 'delivered' || !order.deliveredAt) return [null, null];
  const waitedMs = order.deliveredAt.getTime() - order.createdAt.getTime();
  const onTime = waitedMs <= order.promisedMinutes * MS_PER_MINUTE;
  return [Math.round(waitedMs / MS_PER_MINUTE), onTime ? YES : NO];
}

function paymentCells(payment: Order['payment']): CsvCell[] {
  if (!payment) return [null, null, null];
  if (payment.method !== 'cash') return [PAYMENT_LABELS[payment.method], null, null];
  return [PAYMENT_LABELS.cash, csvMoney(payment.paidWithCents), csvMoney(payment.changeCents)];
}

/** One row per order; `driverNames` by uid (the staff list), empty for an unknown one. */
export function orderCsvRow(order: Order, driverNames: ReadonlyMap<string, string>): CsvCell[] {
  const discountCents = order.lines.reduce((sum, line) => sum + line.discountCents, 0);
  return [
    order.id,
    when(order.createdAt),
    ORIGIN_LABELS[order.origin],
    OFFICE_STATUS_LABEL[order.status],
    order.driverUid ? (driverNames.get(order.driverUid) ?? null) : null,
    order.lines.map(lineText).join(' + '),
    cylinderCount(order.lines),
    csvMoney(order.totalCents),
    csvMoney(discountCents),
    ...paymentCells(order.payment),
    order.cancellation ? CANCEL_REASON_LABELS[order.cancellation.reason] : null,
    order.outsideCoverage ? YES : NO,
    order.promisedMinutes,
    ...deliveryCells(order),
  ];
}

export function shiftCsvHeader(currency: string): string[] {
  return [
    'Jornada',
    'Abierta',
    'Repartidor',
    'Vehículo',
    'Placa',
    'Ayudante',
    'Estado',
    'Km de salida',
    'Km de llegada',
    'Km recorridos',
    'Balones aprobados',
    'Balones entregados',
    'Liquidada',
    money('Efectivo esperado', currency),
    money('Efectivo recibido', currency),
    money('Diferencia de efectivo', currency),
    'Nota de la liquidación',
  ];
}

const unitsOf = (load: Load | null) =>
  load ? Object.values(load).reduce((sum, units) => sum + units, 0) : null;

function settlementCells(settlement: ShiftSettlement | null): CsvCell[] {
  if (!settlement) return [null, null, null, null, null];
  return [
    when(settlement.settledAt),
    csvMoney(settlement.expectedCashCents),
    csvMoney(settlement.cashReceivedCents),
    csvMoney(settlement.cashMismatchCents),
    settlement.note,
  ];
}

/** One row per shift, with its settlement when it was settled (the owner's: PLAN 5.5). */
export function shiftCsvRow(shift: Shift, settlement: ShiftSettlement | null): CsvCell[] {
  const startKm = settlement?.startOdometerKm ?? shift.startOdometerKm;
  const endKm = settlement?.endOdometerKm ?? shift.endOdometerKm;
  return [
    shift.id,
    when(shift.createdAt),
    shift.driverName,
    shift.vehicle.name,
    shift.vehicle.plate,
    shift.helper?.name ?? null,
    SHIFT_STATUS_LABELS[shift.status],
    startKm,
    endKm,
    endKm === null ? null : endKm - startKm,
    unitsOf(shift.approvedLoad),
    unitsOf(shift.soldLoad),
    ...settlementCells(settlement),
  ];
}
