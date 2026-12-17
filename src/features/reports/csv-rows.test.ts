// PLAN 8.2: the rows of the CSV of orders and shifts, without the customer's contact.
import { describe, expect, it } from 'vitest';
import { line } from '../../domain/orders/test-fixtures';
import { delivered, order } from '../../domain/reports/test-fixtures';
import { shift } from '../../domain/shifts/test-fixtures';
import { orderCsvHeader, orderCsvRow, shiftCsvHeader, shiftCsvRow } from './csv-rows';

const NAMES = new Map([['driver-1', 'C. Repartidor']]);

describe('orderCsvRow', () => {
  it('writes a delivered cash order with its times in Peru', () => {
    const row = orderCsvRow(
      delivered(25, 'driver-1', {
        payment: { method: 'cash', amountCents: 5200, paidWithCents: 10_000, changeCents: 4800 },
      }),
      NAMES,
    );
    expect(row).toEqual([
      'order-1',
      '2026-12-10 10:00',
      'App',
      'Entregado',
      'C. Repartidor',
      '1 × Balón 10 kg Marca Uno (Recarga)',
      1,
      '52.00',
      '0.00',
      'Efectivo',
      '100.00',
      '48.00',
      null,
      'No',
      30,
      25,
      'Sí',
    ]);
  });

  it('writes a cancelled phone order with its reason and no payment or times', () => {
    const row = orderCsvRow(
      order({
        origin: 'phone',
        status: 'cancelled',
        cancellation: { reason: 'noEmptyCylinder' },
        outsideCoverage: true,
      }),
      NAMES,
    );
    expect(row.slice(2, 5)).toEqual(['Teléfono', 'Cancelado', null]);
    expect(row.slice(9, 17)).toEqual([null, null, null, 'Sin balón vacío', 'Sí', 30, null, null]);
  });

  it('writes Yape without cash columns, the discount and several lines', () => {
    const row = orderCsvRow(
      delivered(40, 'driver-9', {
        lines: [line({ quantity: 2, discountCents: 1000 }), line({ saleMode: 'full' })],
        payment: { method: 'yape', amountCents: 5200 },
      }),
      NAMES,
    );
    expect(row[4]).toBeNull();
    expect(row[5]).toBe(
      '2 × Balón 10 kg Marca Uno (Recarga) + 1 × Balón 10 kg Marca Uno (Balón completo (incluye envase))',
    );
    expect(row.slice(6, 12)).toEqual([3, '52.00', '10.00', 'Yape', null, null]);
    expect(row.at(-1)).toBe('No');
  });

  it('has a header cell per column, money in the currency symbol', () => {
    expect(orderCsvHeader('PEN')).toHaveLength(orderCsvRow(order(), NAMES).length);
    expect(orderCsvHeader('PEN')).toContain('Total (S/)');
  });

  it('carries no contact of the customer', () => {
    const header = orderCsvHeader('PEN').join(' ').toLowerCase();
    expect(header).not.toMatch(/nombre|teléfono|celular|dirección|referencia/);
  });
});

describe('shiftCsvRow', () => {
  const closed = shift({
    status: 'closed',
    endOdometerKm: 1260,
    soldLoad: { p00: 4, p01: 1 },
    helper: { helperId: 'h00', name: 'P. Ayudante' },
  });
  const settlement = {
    shiftId: 'shift-1',
    driverUid: 'driver-1',
    lines: {},
    cashReceivedCents: 20_000,
    expectedCashCents: 20_800,
    cashMismatchCents: -800,
    note: '=faltó un sencillo',
    declaredEndOdometerKm: 1260,
    endOdometerKm: 1250,
    declaredStartOdometerKm: 1200,
    startOdometerKm: 1200,
    settledBy: 'owner-1',
    settledAt: new Date('2026-11-22T23:30:00Z'),
  };

  it('writes a settled shift with the corrected odometer and its cash', () => {
    expect(shiftCsvRow(closed, settlement)).toEqual([
      'shift-1',
      '2026-11-22 07:00',
      'C. Repartidor',
      'Camión 1',
      'DEM-002',
      'P. Ayudante',
      'Liquidada',
      1200,
      1250,
      50,
      8,
      5,
      '2026-11-22 18:30',
      '208.00',
      '200.00',
      '-8.00',
      '=faltó un sencillo',
    ]);
  });

  it('leaves the settlement empty for a shift still out', () => {
    const row = shiftCsvRow(shift(), null);
    expect(row.slice(8, 10)).toEqual([null, null]);
    expect(row.slice(12)).toEqual([null, null, null, null, null]);
  });

  it('has a header cell per column', () => {
    expect(shiftCsvHeader('PEN')).toHaveLength(shiftCsvRow(shift(), null).length);
  });
});
