import { describe, expect, it } from 'vitest';
import { prepareSettlement } from '../../domain/shifts/settlement';
import type { ShiftTally } from '../../domain/shifts/tally';
import { cashMismatchLabel, differencesSummary, unitsMismatchLabel } from './settlement-copy';
import {
  countOf,
  EMPTY_SETTLEMENT_DRAFT,
  parseCount,
  readDraft,
  returnsOf,
  type SettlementDraft,
} from './settlement-draft';

// PLAN 5.5: the seeded closing shift of A — out with 2 + 1, all delivered, S/ 134.00 in cash.
const TALLY: ShiftTally = {
  leftWith: { p02: 1, p00: 2 },
  delivered: { p00: 2, p02: 1 },
  stillHas: { p00: 0, p02: 0 },
  emptiesExpected: { p00: 2, p02: 1 },
  collectedCents: { cash: 13_400, yape: 0, plin: 0 },
  cashToHandOverCents: 13_400,
  deliveredOrders: 2,
};

const EXACT: SettlementDraft = {
  returnedFull: { p00: '0', p02: '0' },
  emptiesReceived: { p00: '2', p02: '1' },
  cash: '134',
  note: '',
};

describe('parseCount', () => {
  it.each([
    ['0', 0],
    [' 12 ', 12],
    ['9999', 9999],
  ])('reads %j as %d', (raw, count) => {
    expect(parseCount(raw)).toBe(count);
  });

  it.each(['', '-1', '1.5', 'dos', '10000', undefined])('refuses %j', (raw) => {
    expect(parseCount(raw)).toBeNull();
  });
});

describe('readDraft', () => {
  it('starts blank: nothing counted, nothing differs, not complete', () => {
    const reading = readDraft(EMPTY_SETTLEMENT_DRAFT, TALLY);

    expect(reading.isComplete).toBe(false);
    expect(reading.hasMismatch).toBe(false);
    expect(reading.lines.map((line) => line.productId)).toEqual(['p00', 'p02']);
    expect(reading.lines[0]).toMatchObject({ leftWith: 2, delivered: 2, fullMismatch: null });
  });

  it('a count equal to what was expected is complete and needs no note', () => {
    const reading = readDraft(EXACT, TALLY);

    expect(reading.isComplete).toBe(true);
    expect(reading.hasMismatch).toBe(false);
    expect(reading.cashMismatchCents).toBe(0);
  });

  it.each([
    ['a missing empty', { ...EXACT, emptiesReceived: { p00: '1', p02: '1' } }],
    ['a full cylinder back that was sold', { ...EXACT, returnedFull: { p00: '1', p02: '0' } }],
    ['cash short', { ...EXACT, cash: '130' }],
    ['cash over', { ...EXACT, cash: 'S/ 134.50' }],
  ])('%s is a mismatch', (_case, draft) => {
    expect(readDraft(draft, TALLY).hasMismatch).toBe(true);
  });

  it('a mismatch already typed shows even before the rest is counted', () => {
    const reading = readDraft({ ...EMPTY_SETTLEMENT_DRAFT, cash: '100' }, TALLY);

    expect(reading.isComplete).toBe(false);
    expect(reading.cashMismatchCents).toBe(-3_400);
    expect(reading.hasMismatch).toBe(true);
  });
});

describe('countOf', () => {
  it('gives the domain what was counted, which it accepts as the reading says', () => {
    const draft = { ...EXACT, cash: '130', note: 'Faltó cobrar S/ 4 de un vuelto.' };
    const count = countOf(draft, readDraft(draft, TALLY));

    expect(count).toEqual({
      returnedFull: { p00: 0, p02: 0 },
      emptiesReceived: { p00: 2, p02: 1 },
      cashReceivedCents: 13_000,
      note: 'Faltó cobrar S/ 4 de un vuelto.',
    });
    expect(prepareSettlement(count, TALLY)).toMatchObject({
      ok: true,
      value: { cashMismatchCents: -400 },
    });
  });

  it('with a mismatch and no note the domain refuses it, as the form says', () => {
    const draft = { ...EXACT, cash: '130' };

    expect(prepareSettlement(countOf(draft, readDraft(draft, TALLY)), TALLY)).toEqual({
      ok: false,
      issues: [{ field: 'note', code: 'required' }],
    });
  });
});

describe('returnsOf', () => {
  it('adds what goes back to the plant', () => {
    expect(returnsOf(readDraft(EXACT, TALLY))).toEqual({ full: 0, empties: 3 });
  });
});

describe('mismatch labels', () => {
  it.each([
    [0, 'Cuadra'],
    [-1, 'Falta 1'],
    [-3, 'Faltan 3'],
    [1, 'Sobra 1'],
    [2, 'Sobran 2'],
  ])('units %d read %j', (mismatch, label) => {
    expect(unitsMismatchLabel(mismatch)).toBe(label);
  });

  it.each([
    [0, 'Cuadra'],
    [-400, 'Faltan S/ 4.00'],
    [50, 'Sobran S/ 0.50'],
  ])('cash %d reads %j', (mismatch, label) => {
    expect(cashMismatchLabel(mismatch, 'PEN')).toBe(label);
  });
});

describe('differencesSummary', () => {
  const summary = (change: Partial<SettlementDraft>) =>
    differencesSummary(readDraft({ ...EXACT, ...change }, TALLY), 'PEN');

  it('says nothing when everything squares', () => {
    expect(summary({})).toBeNull();
  });

  it('says the cash first, then each kind of cylinder, in words', () => {
    expect(summary({ cash: '130', emptiesReceived: { p00: '1', p02: '1' } })).toBe(
      'Faltan S/ 4.00 en efectivo · falta 1 vacío',
    );
    expect(summary({ returnedFull: { p00: '2', p02: '0' } })).toBe('Sobran 2 llenos');
  });

  it('never nets a shortfall of one product against a surplus of another', () => {
    expect(summary({ emptiesReceived: { p00: '0', p02: '3' } })).toBe(
      'Faltan 2 vacíos · sobran 2 vacíos',
    );
  });
});
