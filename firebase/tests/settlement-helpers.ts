// Shared data of the rules tests that settle a shift (PLAN 5.5): the shift that came back and the
// request of the owner, as the repository writes them.
import { doc, serverTimestamp, Timestamp, writeBatch } from 'firebase/firestore';
import { type Db, MEMBER_NAME, movementPath, plantStockPath, WORLD } from './helpers';
import {
  odometerPath,
  returnIdOf,
  settlementPath,
  shiftId,
  shiftPath,
  storedShift,
} from './shift-helpers';

const A = WORLD.a.d;
const OLD = Timestamp.fromDate(new Date('2026-01-01T00:00:00Z'));

/** The shift `settle` closes by default. */
export const CLOSING_SHIFT = shiftId('Closing');

/** Went out with 6 of p00 and 2 of p01, delivered 4 of p00, came back at 1250 km. */
export const closing = (change: Record<string, unknown> = {}) =>
  storedShift('driver-a', {
    status: 'closing',
    soldLoad: { p00: 4 },
    endOdometerKm: 1250,
    endedBy: 'driver-a',
    endedAt: OLD,
    ...change,
  });

export interface SettlementLine {
  returnedFull: number;
  expectedFull: number;
  fullMismatch: number;
  emptiesReceived: number;
  expectedEmpties: number;
  emptiesMismatch: number;
  [extra: string]: number;
}

/** A line as the domain computes it from what was counted and what was expected. */
export const lineOf = (
  returnedFull: number,
  expectedFull: number,
  empties = 0,
  expectedEmpties = 0,
) => ({
  returnedFull,
  expectedFull,
  fullMismatch: returnedFull - expectedFull,
  emptiesReceived: empties,
  expectedEmpties,
  emptiesMismatch: empties - expectedEmpties,
});

export const BALANCED = { p00: lineOf(2, 2, 4, 4), p01: lineOf(2, 2) };

export interface Settling {
  d?: string;
  id?: string;
  by?: string;
  lines?: Record<string, SettlementLine>;
  /** Fields of the settlement to change or add. */
  settlement?: Record<string, unknown>;
  /** Fields of the shift's update to change or add. */
  shift?: Record<string, unknown>;
  /** The odometer; `null` leaves it out. */
  odometer?: Record<string, unknown> | null;
  /** The plant stock before, by product: [full, empty]. */
  before?: Record<string, [number, number]>;
  /** Products whose return (movement and stock) is left out. */
  skip?: string[];
  /** Products whose return is written even with nothing back (a movement of zero). */
  force?: string[];
  /** Products whose movement is written without its stock. */
  movementOnly?: string[];
  /** What the stock and the movement of a product really move, when not the line's. */
  moved?: Record<string, [number, number]>;
  /** Odometers of other vehicles written along. */
  alsoOdometers?: string[];
  /** Fields of every return movement to change or add. */
  movement?: Record<string, unknown>;
}

const SEEDED_STOCK: Record<string, [number, number]> = { p00: [40, 12], p01: [5, 0] };

/** The request of the owner settling a shift, as the repository writes it. */
export function settle(db: Db, settling: Settling = {}): Promise<void> {
  const d = settling.d ?? A;
  const id = settling.id ?? CLOSING_SHIFT;
  const by = settling.by ?? 'owner-a';
  const lines = settling.lines ?? BALANCED;
  const batch = writeBatch(db);
  batch.set(doc(db, settlementPath(d, id)), {
    driverUid: 'driver-a',
    lines,
    cashReceivedCents: 20800,
    expectedCashCents: 20800,
    cashMismatchCents: 0,
    note: null,
    declaredStartOdometerKm: 1200,
    startOdometerKm: 1200,
    declaredEndOdometerKm: 1250,
    endOdometerKm: 1250,
    settledBy: by,
    settledAt: serverTimestamp(),
    ...settling.settlement,
  });
  batch.update(doc(db, shiftPath(d, id)), {
    status: 'closed',
    updatedAt: serverTimestamp(),
    ...settling.shift,
  });
  for (const vehicleId of settling.alsoOdometers ?? []) {
    batch.set(doc(db, odometerPath(d, vehicleId)), {
      km: 1250,
      shiftId: id,
      updatedAt: serverTimestamp(),
    });
  }
  if (settling.odometer !== null) {
    batch.set(doc(db, odometerPath(d, 'v01')), {
      km: 1250,
      shiftId: id,
      updatedAt: serverTimestamp(),
      ...settling.odometer,
    });
  }
  for (const [productId, line] of Object.entries(lines)) {
    const nothingBack = line.returnedFull === 0 && line.emptiesReceived === 0;
    if (nothingBack && !settling.force?.includes(productId)) continue;
    if (settling.skip?.includes(productId)) continue;
    const [full, empty] = (settling.before ?? SEEDED_STOCK)[productId] ?? [0, 0];
    const [fullDelta, emptyDelta] = settling.moved?.[productId] ?? [
      line.returnedFull,
      line.emptiesReceived,
    ];
    const movementId = returnIdOf(id, productId);
    if (!settling.movementOnly?.includes(productId)) {
      batch.set(doc(db, plantStockPath(d, productId)), {
        full: full + fullDelta,
        empty: empty + emptyDelta,
        lastMovementId: movementId,
        updatedAt: serverTimestamp(),
      });
    }
    batch.set(doc(db, movementPath(d, movementId)), {
      kind: 'shiftReturn',
      productId,
      reason: 'settlement',
      note: null,
      shiftId: id,
      fullDelta,
      emptyDelta,
      fullAfter: full + fullDelta,
      emptyAfter: empty + emptyDelta,
      authorUid: by,
      authorName: MEMBER_NAME,
      createdAt: serverTimestamp(),
      ...settling.movement,
    });
  }
  return batch.commit();
}
