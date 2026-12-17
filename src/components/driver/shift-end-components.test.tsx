import { describe, expect, it } from 'vitest';
import { renderStatic, textOf } from '../../../tests/support/render-static';
import { product } from '../../domain/orders/test-fixtures';
import type { ShiftSettlement } from '../../domain/shifts/settlement';
import { shiftTally } from '../../domain/shifts/tally';
import { endShiftNotice } from '../../features/shifts/driver-shift-copy';
import { EndShiftNotice } from './end-shift-notice';
import { SettlementView } from './settlement-view';
import { ShiftPause } from './shift-pause';
import { ShiftTallyView } from './shift-tally';

const html = (element: React.ReactElement) => renderStatic(element, { path: '/' });
const PRODUCTS = [product('p00'), product('p01', { name: 'Balón 5 kg', brand: 'Marca Dos' })];

// PLAN 5.5: the driver's "cuadre".
describe('ShiftTallyView', () => {
  const tally = shiftTally({ approvedLoad: { p00: 6, p01: 2 }, soldLoad: { p00: 3 } }, [
    {
      payment: { method: 'cash', amountCents: 9600, paidWithCents: 10_000, changeCents: 400 },
      lines: [{ productId: 'p00', quantity: 2, saleMode: 'refill' }],
    },
    {
      payment: { method: 'yape', amountCents: 6000 },
      lines: [{ productId: 'p00', quantity: 1, saleMode: 'full' }],
    },
  ]);
  const text = textOf(html(<ShiftTallyView tally={tally} products={PRODUCTS} currency="PEN" />));

  it('shows went out with, delivered and still has by product', () => {
    expect(text).toMatch(/Producto\s*Salida\s*Entregados\s*Quedan/);
    expect(text).toMatch(/Balón 10 kg · Marca Uno\s*6\s*3\s*3/);
    expect(text).toMatch(/Balón 5 kg · Marca Dos\s*2\s*0\s*2/);
  });

  it('shows what was collected by method and only the cash to hand over', () => {
    expect(text).toContain('Cobraste en 2 pedidos');
    expect(text).toMatch(/Efectivo\s*S\/ 96\.00/);
    expect(text).toMatch(/Yape\s*S\/ 60\.00/);
    expect(text).toMatch(/Plin\s*S\/ 0\.00/);
    expect(text).toMatch(/Efectivo a entregar\s*S\/ 96\.00/);
  });

  it('puts the cash to hand over and the way to the plant before the products', () => {
    expect(text).toMatch(
      /Tu cuadre\.\s*Efectivo a entregar\s*S\/ 96\.00\s*Ve a planta: ahí cuentan contigo lo que devuelves y cierran la jornada\.\s*Balones llenos por producto\s*Producto/,
    );
  });

  it('shows the empties to hand over: one per refill unit', () => {
    expect(text).toMatch(/Vacíos a entregar\s*Balón 10 kg · Marca Uno\s*2/);
  });
});

// avisos-pedidos §9.8.
describe('SettlementView', () => {
  const settlement: ShiftSettlement = {
    shiftId: 's1',
    driverUid: 'd1',
    lines: {
      p00: {
        returnedFull: 2,
        expectedFull: 3,
        fullMismatch: -1,
        emptiesReceived: 2,
        expectedEmpties: 2,
        emptiesMismatch: 0,
      },
    },
    cashReceivedCents: 9000,
    expectedCashCents: 9600,
    cashMismatchCents: -600,
    note: 'Un balón quedó en la tienda.',
    declaredStartOdometerKm: null,
    startOdometerKm: null,
    declaredEndOdometerKm: null,
    endOdometerKm: null,
    settledBy: 'o1',
    settledAt: new Date('2026-12-15T20:00:00Z'),
  };
  const text = textOf(
    html(
      <SettlementView
        settlement={settlement}
        products={PRODUCTS}
        distributorName="Gas Demo Norte"
        currency="PEN"
        dateText="15 dic 2026"
      />,
    ),
  );

  it('opens and closes with the texts of §9.8', () => {
    expect(text).toContain(
      'Así quedó la liquidación de tu jornada del 15 dic 2026. La ven solo Gas Demo Norte (su titular) y tú.',
    );
    expect(text).toContain(
      'Si no estás de acuerdo con una diferencia o con su nota, habla con Gas Demo Norte.',
    );
  });

  it('says each difference in words, with the note', () => {
    expect(text).toContain('Llenos devueltos: 2 de 3 · faltan 1');
    expect(text).toContain('Vacíos entregados: 2 de 2');
    expect(text).toContain('Faltan S/ 6.00');
    expect(text).toContain('Un balón quedó en la tienda.');
    expect(text).not.toContain('corregido');
  });

  it('tells the driver an odometer the owner corrected, beside what it wrote', () => {
    const corrected = {
      ...settlement,
      declaredEndOdometerKm: 12_270,
      endOdometerKm: 1227,
      declaredStartOdometerKm: 1200,
      startOdometerKm: 1200,
    };
    const out = textOf(
      html(
        <SettlementView
          settlement={corrected}
          products={PRODUCTS}
          distributorName="Gas Demo Norte"
          currency="PEN"
          dateText="15 dic 2026"
        />,
      ),
    );

    expect(out).toContain('Kilometraje de llegada corregido: 1,227 km (anotaste 12,270 km).');
    expect(out).not.toContain('Kilometraje de salida corregido');
  });
});

// PLAN 5.3, avisos-pedidos §9.5.
describe('ShiftPause', () => {
  const LONG_AGO = new Date('2026-12-15T15:00:00Z');
  const pause = (status: 'approved' | 'paused', isWritable = true, updatedAt = LONG_AGO) =>
    textOf(
      html(
        <ShiftPause
          shift={{ id: 's1', status, updatedAt }}
          distributorId="d"
          uid="u"
          isWritable={isWritable}
          onChanged={() => {}}
          showEnd
        />,
      ),
    );

  it('offers to pause and to end a shift that is out', () => {
    expect(pause('approved')).toContain('Pausar jornada');
    expect(pause('approved')).toContain('Terminar jornada');
    expect(pause('approved')).not.toContain('Estás en pausa');
  });

  it('says paused that no new orders come and the one in hand is finished, and offers to resume', () => {
    const text = pause('paused');
    expect(text).toContain('Estás en pausa: no recibes pedidos nuevos. Terminas el que llevas.');
    expect(text).toContain('Reanudar');
  });

  it('offers no pause when the distributor is read-only', () => {
    expect(pause('approved', false)).not.toContain('Pausar jornada');
  });

  it('a shift that just changed says how long until it can be paused or resumed', () => {
    const justNow = new Date();

    expect(pause('approved', true, justNow)).toMatch(/Podrás pausar en (9|10) s\./);
    expect(pause('paused', true, justNow)).toMatch(/Podrás reanudar en (9|10) s\./);
    expect(pause('approved')).not.toContain('Podrás');
  });

  it('keeps the waiting button focusable: aria-disabled, never disabled', () => {
    const markup = html(
      <ShiftPause
        shift={{ id: 's1', status: 'approved', updatedAt: new Date() }}
        distributorId="d"
        uid="u"
        isWritable
        onChanged={() => {}}
      />,
    );
    expect(markup).toMatch(/<button[^>]*aria-disabled="true"[^>]*>[^]*Pausar jornada/);
    expect(markup).not.toMatch(/<button[^>]*\sdisabled=""[^>]*>[^]*Pausar jornada/);
  });
});

// avisos-pedidos §9.6: the same words, the second sentence behind "Ver más".
describe('EndShiftNotice', () => {
  const markup = html(<EndShiftNotice notice={endShiftNotice('Gas Demo')} />);

  it('shows the first sentence and keeps the rest, closed, behind "Ver más"', () => {
    expect(markup).toMatch(
      /<p>Al terminar tu jornada se anota el kilometraje de llegada y Gas Demo cuenta contigo lo que devolviste\.<\/p><details/,
    );
    expect(markup).not.toContain('<details open');
    expect(textOf(markup)).toMatch(
      /Ver más\s*Verás tu cuadre: lo que saliste, lo que entregaste, lo que te queda y lo que cobraste\./,
    );
  });
});
