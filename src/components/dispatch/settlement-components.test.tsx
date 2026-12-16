import { describe, expect, it } from 'vitest';
import { count, renderStatic, textOf } from '../../../tests/support/render-static';
import { product } from '../../domain/orders/test-fixtures';
import type { ShiftSettlement } from '../../domain/shifts/settlement';
import type { ShiftTally } from '../../domain/shifts/tally';
import { AT, shift } from '../../domain/shifts/test-fixtures';
import {
  CLOSING_FOR_DISPATCHER,
  SETTLE_BUTTON,
  SETTLEMENT_RESPONSIBILITY,
} from '../../features/shifts/settlement-copy';
import { ActiveShiftRow } from './active-shift-row';
import { ClosingShiftRow } from './closing-shift-row';
import { SettledShiftRow } from './settled-shift-row';
import { SettlementForm } from './settlement-form';
import { SettlementView } from './settlement-view';
import { ShiftSummary } from './shift-summary';

// PLAN 5.3 and 5.5, docs/legal/avisos-pedidos.md §9.5 and §9.7.

const html = (element: React.ReactElement) => renderStatic(element, { path: '/' });
const CLOSING = shift({
  id: 'closing-1',
  driverName: 'O. Repartidora',
  status: 'closing',
  approvedLoad: { p00: 2 },
  soldLoad: { p00: 2 },
  endOdometerKm: 1227,
  endedAt: AT,
});
const TALLY: ShiftTally = {
  leftWith: { p00: 2 },
  delivered: { p00: 2 },
  stillHas: { p00: 0 },
  emptiesExpected: { p00: 2 },
  collectedCents: { cash: 9600, yape: 4800, plin: 0 },
  cashToHandOverCents: 9600,
  deliveredOrders: 3,
};
const PRODUCTS = [product('p00')];
const OWNER = { uid: 'owner-1', role: 'owner' } as const;

describe('the owner settles a shift', () => {
  const form = (canSettle: boolean) =>
    html(
      <SettlementForm
        distributorId="d1"
        shift={CLOSING}
        tally={TALLY}
        actor={OWNER}
        products={PRODUCTS}
        currency="PEN"
        canSettle={canSettle}
        vehicleLastKm={null}
        onSettled={() => undefined}
      />,
    );

  it('says who reads it, what is expected and what deciding a difference means', () => {
    const text = textOf(form(true));

    expect(text).toContain(
      'Esta liquidación la ven solo tú y O. Repartidora. Queda registrada con la fecha y no se cambia desde Hornilla.',
    );
    expect(text).toContain('Salió con 2 · entregó 2');
    expect(text).toContain('Esperado 0');
    expect(text).toContain('Esperado 2');
    expect(text).toContain('Esperado S/ 96.00');
    expect(text).toContain('Cobrado con Yape');
    expect(text).toContain(SETTLE_BUTTON);
    expect(text).toContain(SETTLEMENT_RESPONSIBILITY);
  });

  it('starts with every count blank: nothing is taken for counted', () => {
    const out = form(true);

    expect(count(out, /<input[^>]*value=""/)).toBe(3);
    expect(textOf(out)).not.toContain('Nota de la diferencia');
  });

  it('a read-only distributor shows the counts without the button', () => {
    const text = textOf(form(false));

    expect(text).not.toContain(SETTLE_BUTTON);
    expect(count(form(false), /<input[^>]*disabled/)).toBe(5);
  });

  // PLAN §11, 2026-12-15 and 2026-12-16: the owner may correct a wrong odometer.
  it('prefills both odometers with what the driver declared, in their own group', () => {
    const out = form(true);
    const text = textOf(out);

    expect(text).toContain('Kilometraje');
    expect(text).toContain('Kilometraje de salida');
    expect(text).toContain('Declaró 1,200 km');
    expect(text).toContain('Kilometraje de llegada');
    expect(text).toContain('Declaró 1,227 km');
    expect(text).toContain('Recorrió 27 km. Una jornada suma hasta 1,000 km.');
    expect(count(out, /<input[^>]*value="1200"/)).toBe(1);
    expect(count(out, /<input[^>]*value="1227"/)).toBe(1);
    expect(text).not.toContain('Corregido');
  });

  it('orders balones, efectivo and, last and folded, the odometers with their values in one line', () => {
    const out = form(true);
    const text = textOf(out);

    expect(text.indexOf('Salió con 2')).toBeLessThan(text.indexOf('Efectivo recibido'));
    expect(text.indexOf('Efectivo recibido')).toBeLessThan(
      text.indexOf('Corregir kilometraje (solo si está mal)'),
    );
    expect(out).toMatch(/aria-expanded="false"[^>]*>Corregir kilometraje \(solo si está mal\)/);
    expect(text).toContain('Salida 1,200 km · llegada 1,227 km · recorrió 27 km');
    expect(out).toMatch(/<div[^>]*hidden=""[^>]*>[^]*Kilometraje de salida/);
  });

  it('writes the cash after a fixed "S/", with a decimal keyboard', () => {
    const out = form(true);

    expect(out).toMatch(/<span aria-hidden="true"[^>]*>S\/<\/span><input[^>]*inputMode="decimal"/);
  });
});

describe('a settled shift', () => {
  const settlement: ShiftSettlement = {
    shiftId: 'closing-1',
    driverUid: 'driver-1',
    lines: {
      p00: {
        returnedFull: 0,
        expectedFull: 0,
        fullMismatch: 0,
        emptiesReceived: 1,
        expectedEmpties: 2,
        emptiesMismatch: -1,
      },
    },
    cashReceivedCents: 9000,
    expectedCashCents: 9600,
    cashMismatchCents: -600,
    note: 'Un vacío quedó en la casa del cliente.',
    declaredStartOdometerKm: 1200,
    startOdometerKm: 1200,
    declaredEndOdometerKm: 1227,
    endOdometerKm: 1227,
    settledBy: 'owner-1',
    settledAt: AT,
  };

  it('reads what was counted against what was expected, each mismatch and the note', () => {
    const text = textOf(
      html(<SettlementView settlement={settlement} products={PRODUCTS} currency="PEN" />),
    );

    expect(text).toContain('Liquidada el');
    expect(text).toContain('Falta 1');
    expect(text).toContain('Faltan S/ 6.00');
    expect(text).toContain('Un vacío quedó en la casa del cliente.');
    expect(text).not.toContain(SETTLE_BUTTON);
    expect(text).not.toContain('Kilometraje corregido');
  });

  it('shows the declared odometer beside the final one when the owner corrected it', () => {
    const corrected = { ...settlement, declaredEndOdometerKm: 12_270, endOdometerKm: 1227 };
    const text = textOf(
      html(<SettlementView settlement={corrected} products={PRODUCTS} currency="PEN" />),
    );

    expect(text).toContain('Kilometraje corregido');
    expect(text).toMatch(/Llegada\s*1,227 km\s*declaró 12,270 km/);
    expect(text).not.toContain('Salida');
  });
});

describe('the settled shifts of the office', () => {
  const CLOSED = { ...CLOSING, id: 'closed-1', status: 'closed' as const };

  it('the owner opens the settlement; no money in the row', () => {
    const out = html(<SettledShiftRow shift={CLOSED} isOwner />);

    expect(out).toContain('href="/central/jornadas/closed-1"');
    expect(textOf(out)).toContain('Ver liquidación');
    expect(textOf(out)).toContain('recorrió 27 km');
    expect(textOf(out)).not.toContain('S/');
  });

  it('says the date first, and the whole row opens it', () => {
    const out = html(<SettledShiftRow shift={CLOSED} isOwner />);

    expect(textOf(out)).toMatch(/contenido\s+\d{1,2} \w+\.? 2026, .*O\. Repartidora/);
    expect(out).toMatch(/<a[^>]*class="[^"]*after:absolute after:inset-0/);
  });

  it('the dispatcher opens the shift, which shows no money', () => {
    const out = html(<SettledShiftRow shift={CLOSED} isOwner={false} />);

    expect(out).toContain('href="/central/jornadas/closed-1"');
    expect(textOf(out)).toContain('Ver jornada');
    expect(textOf(out)).not.toContain('liquidación');
  });
});

describe('the board of shifts', () => {
  it('the owner goes to settle a shift that came back', () => {
    const out = html(<ClosingShiftRow shift={CLOSING} isOwner />);

    expect(out).toContain('href="/central/jornadas/closing-1"');
    expect(out).toMatch(
      /<a[^>]*class="[^"]*bg-primary text-primary-foreground[^"]*"[^>]*>Liquidar/,
    );
    // Its column says "Por liquidar": the row says when it came back instead.
    expect(textOf(out)).not.toContain('Por liquidar');
    expect(textOf(out)).toMatch(/volvió a las \d{1,2}:\d{2}/);
  });

  it('the dispatcher sees it waits, with no way to settle it nor any money', () => {
    const text = textOf(html(<ClosingShiftRow shift={CLOSING} isOwner={false} />));
    const out = html(<ClosingShiftRow shift={CLOSING} isOwner={false} />);

    expect(text).toContain('La liquida el titular.');
    expect(out).not.toContain('/central/jornadas/');
    expect(text).not.toContain('S/');
  });

  it('a paused driver carrying an order shows both', () => {
    const paused = shift({ status: 'paused', currentOrderId: 'AbCdEfGhIjKlMnOpQrSt' });
    const order = { id: 'AbCdEfGhIjKlMnOpQrSt', status: 'onTheWay', driverUid: 'driver-1' };
    const text = textOf(html(<ActiveShiftRow shift={paused} currentOrder={order as never} />));

    expect(text).toContain('En pausa');
    expect(text).toContain('En camino');
  });

  it('the summary of a shift carries no money, for anybody', () => {
    const text = textOf(html(<ShiftSummary shift={CLOSING} />));

    expect(text).toContain('1,227 km · recorrió 27 km');
    expect(text).not.toContain('S/');
  });

  it('the text for the dispatcher says who settles it', () => {
    expect(CLOSING_FOR_DISPATCHER).toContain('La liquida el titular');
  });
});
