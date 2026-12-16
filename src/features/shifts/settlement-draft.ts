import { parseMoneyCents } from '../../domain/money/parse';
import { loadLines } from '../../domain/shifts/load';
import type { SettlementCount } from '../../domain/shifts/settlement';
import type { ShiftTally } from '../../domain/shifts/tally';

// The owner's settlement form as typed (PLAN 5.5): every count starts blank, so nothing is taken
// for counted that was not counted, and each count shows beside what was expected. The domain
// (`prepareSettlement`) and the rules judge the count again when it is sent.

export type CountKind = 'returnedFull' | 'emptiesReceived';

export interface SettlementDraft {
  returnedFull: Readonly<Record<string, string>>;
  emptiesReceived: Readonly<Record<string, string>>;
  cash: string;
  note: string;
}

export const EMPTY_SETTLEMENT_DRAFT: SettlementDraft = {
  returnedFull: {},
  emptiesReceived: {},
  cash: '',
  note: '',
};

/** One product of the load: what came back as typed (null while blank or not a number). */
export interface DraftLine {
  productId: string;
  leftWith: number;
  delivered: number;
  expectedFull: number;
  expectedEmpties: number;
  returnedFull: number | null;
  emptiesReceived: number | null;
  /** Counted − expected; null until counted. */
  fullMismatch: number | null;
  emptiesMismatch: number | null;
}

export interface DraftReading {
  lines: DraftLine[];
  cashCents: number | null;
  cashMismatchCents: number | null;
  /** Every count typed and readable. */
  isComplete: boolean;
  /** Something counted differs from what was expected: the note is required. */
  hasMismatch: boolean;
}

const WHOLE = /^\d{1,4}$/;

/** A count of cylinders as typed: whole and not negative, or null. */
export function parseCount(raw: string | undefined): number | null {
  const text = (raw ?? '').trim();
  return WHOLE.test(text) ? Number(text) : null;
}

const minus = (a: number | null, b: number) => (a === null ? null : a - b);

/** The draft read against the shift's tally: the lines, the cash and what differs. */
export function readDraft(draft: SettlementDraft, tally: ShiftTally): DraftReading {
  const lines = loadLines(tally.leftWith).map(({ productId, quantity }): DraftLine => {
    const expectedFull = tally.stillHas[productId] ?? 0;
    const expectedEmpties = tally.emptiesExpected[productId] ?? 0;
    const returnedFull = parseCount(draft.returnedFull[productId]);
    const emptiesReceived = parseCount(draft.emptiesReceived[productId]);
    return {
      productId,
      leftWith: quantity,
      delivered: tally.delivered[productId] ?? 0,
      expectedFull,
      expectedEmpties,
      returnedFull,
      emptiesReceived,
      fullMismatch: minus(returnedFull, expectedFull),
      emptiesMismatch: minus(emptiesReceived, expectedEmpties),
    };
  });
  const cashCents = parseMoneyCents(draft.cash);
  const cashMismatchCents = minus(cashCents, tally.cashToHandOverCents);
  const differs = (value: number | null) => value !== null && value !== 0;
  return {
    lines,
    cashCents,
    cashMismatchCents,
    isComplete:
      cashCents !== null &&
      lines.every((line) => line.returnedFull !== null && line.emptiesReceived !== null),
    hasMismatch:
      differs(cashMismatchCents) ||
      lines.some((line) => differs(line.fullMismatch) || differs(line.emptiesMismatch)),
  };
}

/** What the owner counted, for `settleShift`: only once the reading is complete. */
export function countOf(draft: SettlementDraft, reading: DraftReading): SettlementCount {
  const by = (pick: (line: DraftLine) => number | null) =>
    Object.fromEntries(reading.lines.map((line) => [line.productId, pick(line) ?? 0]));
  return {
    returnedFull: by((line) => line.returnedFull),
    emptiesReceived: by((line) => line.emptiesReceived),
    cashReceivedCents: reading.cashCents ?? 0,
    note: draft.note,
  };
}

/** Full cylinders and empties that go back to the plant with this count. */
export function returnsOf(reading: DraftReading): { full: number; empties: number } {
  return reading.lines.reduce(
    (sum, line) => ({
      full: sum.full + (line.returnedFull ?? 0),
      empties: sum.empties + (line.emptiesReceived ?? 0),
    }),
    { full: 0, empties: 0 },
  );
}
