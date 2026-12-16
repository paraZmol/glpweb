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
    expect(count(form(false), /<input[^>]*disabled/)).toBe(3);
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
  });
});

describe('the board of shifts', () => {
  it('the owner goes to settle a shift that came back', () => {
    const out = html(<ClosingShiftRow shift={CLOSING} isOwner />);

    expect(out).toContain('href="/central/jornadas/closing-1"');
    expect(textOf(out)).toContain('Por liquidar');
  });

  it('the dispatcher sees it waits, with no way to settle it nor any money', () => {
    const text = textOf(html(<ClosingShiftRow shift={CLOSING} isOwner={false} />));
    const out = html(<ClosingShiftRow shift={CLOSING} isOwner={false} />);

    expect(text).toContain('Por liquidar');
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
