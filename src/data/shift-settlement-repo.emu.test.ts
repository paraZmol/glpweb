// PLAN 5.3–5.5 (user 2026-12-15) against the emulators, through the rules: pausing, bringing a
// shift back, the tally, the owner's settlement (with the stock it returns and the odometer it
// leaves), who reads a settlement, and the helper and odometer checks of the next opening. The
// seed gives A a driver out on the truck with helper h00 (approvedA, with its order assignedA)
// and a second driver back on the motorcycle with two delivered orders (closingA).
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { SEED_DISTRIBUTORS, SEED_SHIFT_IDS, SEED_USERS } from '../../tests/seed/data';
import { seedEmulators } from '../../tests/seed/seed';
import { signInAs } from '../../tests/support/emulated-session';
import { returnMovementIdOf } from '../domain/shifts/settlement';
import {
  ShiftChangeError,
  ShiftNotOpenedError,
  ShiftSettlementError,
} from '../domain/shifts/errors';
import { InvalidInputError, PermissionDeniedError } from '../domain/tenancy/errors';
import { signOutSession } from './auth-repo';
import { listPlantStock, listStockMovements } from './plant-stock-repo';
import { bringShiftBack, pauseShift } from './shift-lifecycle-repo';
import {
  getSettlement,
  listDriverSettlements,
  settleShift,
  tallyOfShift,
} from './shift-settlement-repo';
import { getShift, listSettledShifts, openShift } from './shifts-repo';
import { MAX_SHIFT_KM } from '../domain/shifts/constants';
import { backdateShiftAsAdmin, setVehicleOdometerAsAdmin } from '../../tests/support/emulator';

const { a: A } = SEED_DISTRIBUTORS;
const { ownerA, dispatcherA, driverA, driverA2, ownerB } = SEED_USERS;
const AS_OWNER = { uid: ownerA.uid, role: 'owner' } as const;
const AS_DISPATCHER = { uid: dispatcherA.uid, role: 'dispatcher' } as const;
const AS_DRIVER = { uid: driverA.uid, role: 'driver' } as const;
const OUT = SEED_SHIFT_IDS.approvedA;
const BACK = SEED_SHIFT_IDS.closingA;
/** What the second driver brought back: no full cylinders, every empty, all the cash. */
const BALANCED = {
  returnedFull: {},
  emptiesReceived: { p00: 2, p02: 1 },
  cashReceivedCents: 13400,
  note: '',
};

const stockOf = async (productId: string) =>
  (await listPlantStock(A.id)).find((stock) => stock.productId === productId);

beforeEach(async () => {
  await signOutSession();
  await seedEmulators();
});

afterAll(async () => {
  await signOutSession();
});

describe('pausing and bringing a shift back', () => {
  it('the driver pauses and resumes its shift; the office too', async () => {
    await signInAs(driverA);
    await pauseShift({ distributorId: A.id, shiftId: OUT, actor: AS_DRIVER, to: 'paused' });
    const paused = await getShift(A.id, OUT);
    expect(paused).toMatchObject({ status: 'paused', pausedBy: AS_DRIVER.uid });
    expect(paused?.pausedAt).toBeInstanceOf(Date);
    await expect(
      pauseShift({ distributorId: A.id, shiftId: OUT, actor: AS_DRIVER, to: 'paused' }),
    ).rejects.toEqual(new ShiftChangeError('notApproved'));

    await signInAs(dispatcherA);
    const resume = () =>
      pauseShift({ distributorId: A.id, shiftId: OUT, actor: AS_DISPATCHER, to: 'approved' });
    // Right after a change it waits PAUSE_TOGGLE_MIN_SECONDS.
    await expect(resume()).rejects.toEqual(new ShiftChangeError('tooSoon'));
    await backdateShiftAsAdmin(A.id, OUT);
    await resume();
    const resumed = await getShift(A.id, OUT);
    // The resume is signed apart: who paused stays.
    expect(resumed).toMatchObject({
      status: 'approved',
      pausedBy: AS_DRIVER.uid,
      resumedBy: AS_DISPATCHER.uid,
    });
    expect(resumed?.resumedAt).toBeInstanceOf(Date);
  });

  it('a device whose clock runs ahead is told to wait, not that it has no permission', async () => {
    await signInAs(driverA);
    const change = (to: 'paused' | 'approved') =>
      pauseShift({ distributorId: A.id, shiftId: OUT, actor: AS_DRIVER, to });
    await change('paused');
    // By its own clock the wait is long over; the server's says it is not.
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 180_000 });
    try {
      await expect(change('approved')).rejects.toEqual(new ShiftChangeError('tooSoon'));
    } finally {
      vi.useRealTimers();
    }
    await backdateShiftAsAdmin(A.id, OUT);
    await change('approved');
    expect((await getShift(A.id, OUT))?.status).toBe('approved');
  });

  it('is not brought back while the driver carries an order, nor below the departure', async () => {
    await signInAs(driverA);
    const back = (endOdometerKm: number) =>
      bringShiftBack({ distributorId: A.id, shiftId: OUT, actor: AS_DRIVER, endOdometerKm });
    await expect(back(48300)).rejects.toEqual(new ShiftChangeError('carryingOrder'));

    await signInAs(ownerA);
    const owner = (endOdometerKm: number) =>
      bringShiftBack({ distributorId: A.id, shiftId: BACK, actor: AS_OWNER, endOdometerKm });
    await expect(owner(12100)).rejects.toEqual(new ShiftChangeError('notOut'));
  });

  it(`the owner corrects the arrival odometer, up to ${MAX_SHIFT_KM} km after the departure`, async () => {
    await signInAs(ownerA);
    const shift = await getShift(A.id, BACK);
    if (!shift?.endOdometerKm) throw new Error('The seed has no closing shift');
    const settle = (endOdometerKm: number) =>
      settleShift({
        distributorId: A.id,
        shiftId: BACK,
        actor: AS_OWNER,
        count: BALANCED,
        endOdometerKm,
      });
    for (const km of [shift.startOdometerKm + MAX_SHIFT_KM + 1, shift.startOdometerKm - 1]) {
      await expect(settle(km)).rejects.toBeInstanceOf(InvalidInputError);
    }
    const corrected = shift.startOdometerKm + 5;
    await settle(corrected);
    expect(await getShift(A.id, BACK)).toMatchObject({
      status: 'closed',
      endOdometerKm: corrected,
    });
    expect(await getSettlement(A.id, BACK)).toMatchObject({
      declaredEndOdometerKm: shift.endOdometerKm,
      endOdometerKm: corrected,
    });
    // The next departure of the motorcycle starts from the corrected arrival.
    await signInAs(driverA2);
    await openShift({
      distributorId: A.id,
      driverUid: driverA2.uid,
      input: { vehicleId: 'v00', helperId: null, load: { p00: 1 }, startOdometerKm: corrected },
    });
  });
});

describe('the owner corrects the departure odometer (rules-breaker, 2026-12-16)', () => {
  const settleFrom = (startOdometerKm: number) =>
    settleShift({
      distributorId: A.id,
      shiftId: BACK,
      actor: AS_OWNER,
      count: BALANCED,
      startOdometerKm,
    });

  it('kept in the settlement with the declared one; the arrival is judged against it', async () => {
    await signInAs(ownerA);
    const shift = await getShift(A.id, BACK);
    if (!shift?.endOdometerKm) throw new Error('The seed has no closing shift');
    const arrival = shift.endOdometerKm;
    await setVehicleOdometerAsAdmin(A.id, shift.vehicle.vehicleId, {
      km: shift.startOdometerKm + 10,
      shiftId: OUT,
    });
    for (const [km, field, code] of [
      [shift.startOdometerKm + 9, 'startOdometerKm', 'notAbove'],
      [shift.startOdometerKm + 10.5, 'startOdometerKm', 'invalid'],
      [arrival + 1, 'endOdometerKm', 'notAbove'],
    ] as const) {
      await expect(settleFrom(km)).rejects.toEqual(new InvalidInputError([{ field, code }]));
    }
    const corrected = shift.startOdometerKm + 10;
    await settleFrom(corrected);
    expect(await getShift(A.id, BACK)).toMatchObject({
      status: 'closed',
      startOdometerKm: corrected,
      endOdometerKm: arrival,
    });
    expect(await getSettlement(A.id, BACK)).toMatchObject({
      declaredStartOdometerKm: shift.startOdometerKm,
      startOdometerKm: corrected,
      declaredEndOdometerKm: arrival,
      endOdometerKm: arrival,
    });
  });

  it('kept as declared, it is not compared with an arrival settled since', async () => {
    await signInAs(ownerA);
    const shift = await getShift(A.id, BACK);
    if (!shift?.endOdometerKm) throw new Error('The seed has no closing shift');
    await setVehicleOdometerAsAdmin(A.id, shift.vehicle.vehicleId, {
      km: shift.startOdometerKm + 10,
      shiftId: OUT,
    });
    await settleFrom(shift.startOdometerKm);
    expect(await getSettlement(A.id, BACK)).toMatchObject({
      declaredStartOdometerKm: shift.startOdometerKm,
      startOdometerKm: shift.startOdometerKm,
    });
  });
});

describe('the settled shifts ("Liquidadas", 2026-12-16)', () => {
  it('the office lists them, the last one back first; a driver does not', async () => {
    await signInAs(ownerA);
    expect(await listSettledShifts(A.id)).toEqual([]);
    await settleShift({ distributorId: A.id, shiftId: BACK, actor: AS_OWNER, count: BALANCED });
    expect((await listSettledShifts(A.id)).map((shift) => shift.id)).toEqual([BACK]);
    await signInAs(dispatcherA);
    expect((await listSettledShifts(A.id)).map((shift) => shift.id)).toEqual([BACK]);
    await signInAs(driverA2);
    await expect(listSettledShifts(A.id)).rejects.toBeInstanceOf(PermissionDeniedError);
    await signInAs(ownerB);
    await expect(listSettledShifts(A.id)).rejects.toBeInstanceOf(PermissionDeniedError);
  });
});

describe('the tally and the settlement (only the owner)', () => {
  it('tallies what the shift took, delivered, still has and collected', async () => {
    await signInAs(ownerA);
    const shift = await getShift(A.id, BACK);
    if (!shift) throw new Error('The seed has no closing shift');
    expect(await tallyOfShift(A.id, shift)).toMatchObject({
      leftWith: { p00: 2, p02: 1 },
      delivered: { p00: 2, p02: 1 },
      stillHas: { p00: 0, p02: 0 },
      emptiesExpected: { p00: 2, p02: 1 },
      cashToHandOverCents: 13400,
    });
  });

  it('the owner settles it: closed, empties to the plant, odometer kept', async () => {
    await signInAs(ownerA);
    const p00Before = await stockOf('p00');
    await settleShift({ distributorId: A.id, shiftId: BACK, actor: AS_OWNER, count: BALANCED });

    expect(await getShift(A.id, BACK)).toMatchObject({ status: 'closed' });
    expect(await getSettlement(A.id, BACK)).toMatchObject({
      driverUid: driverA2.uid,
      cashReceivedCents: 13400,
      expectedCashCents: 13400,
      cashMismatchCents: 0,
      note: null,
      declaredStartOdometerKm: 12040,
      startOdometerKm: 12040,
      declaredEndOdometerKm: 12067,
      endOdometerKm: 12067,
      settledBy: ownerA.uid,
      lines: {
        p00: { returnedFull: 0, expectedFull: 0, emptiesReceived: 2, expectedEmpties: 2 },
        p02: { returnedFull: 0, expectedFull: 0, emptiesReceived: 1, expectedEmpties: 1 },
      },
    });
    expect(await stockOf('p00')).toMatchObject({
      full: p00Before?.full,
      empty: (p00Before?.empty ?? 0) + 2,
    });
    expect(await stockOf('p02')).toMatchObject({ full: 0, empty: 1 });
    const movements = await listStockMovements(A.id);
    expect(movements.map((movement) => movement.id)).toContain(returnMovementIdOf(BACK, 'p02'));

    // The driver reads its own settlement; the dispatcher does not.
    await signInAs(driverA2);
    expect(await getSettlement(A.id, BACK)).toMatchObject({ driverUid: driverA2.uid });
    expect((await listDriverSettlements(A.id, driverA2.uid)).map((s) => s.shiftId)).toEqual([BACK]);
    await signInAs(dispatcherA);
    await expect(getSettlement(A.id, BACK)).rejects.toBeInstanceOf(PermissionDeniedError);

    // Next departure of the motorcycle: never below the arrival the settlement kept.
    await signInAs(driverA2);
    const input = (startOdometerKm: number) => ({
      vehicleId: 'v00',
      helperId: null,
      load: { p00: 1 },
      startOdometerKm,
    });
    await expect(
      openShift({ distributorId: A.id, driverUid: driverA2.uid, input: input(12066) }),
    ).rejects.toBeInstanceOf(InvalidInputError);
    await openShift({ distributorId: A.id, driverUid: driverA2.uid, input: input(12067) });
  });

  it('a helper out with another shift cannot leave again', async () => {
    await signInAs(ownerA);
    await settleShift({ distributorId: A.id, shiftId: BACK, actor: AS_OWNER, count: BALANCED });

    await signInAs(driverA2);
    await expect(
      openShift({
        distributorId: A.id,
        driverUid: driverA2.uid,
        input: { vehicleId: 'v01', helperId: 'h00', load: { p00: 1 }, startOdometerKm: 48300 },
      }),
    ).rejects.toEqual(new ShiftNotOpenedError('helperBusy'));
  });

  it('refuses the dispatcher, and a mismatch without a note', async () => {
    await signInAs(dispatcherA);
    await expect(
      settleShift({ distributorId: A.id, shiftId: BACK, actor: AS_DISPATCHER, count: BALANCED }),
    ).rejects.toEqual(new ShiftSettlementError('notOwner'));

    await signInAs(ownerA);
    const short = { ...BALANCED, cashReceivedCents: 13000 };
    await expect(
      settleShift({ distributorId: A.id, shiftId: BACK, actor: AS_OWNER, count: short }),
    ).rejects.toBeInstanceOf(InvalidInputError);
    await settleShift({
      distributorId: A.id,
      shiftId: BACK,
      actor: AS_OWNER,
      count: { ...short, note: 'Faltan S/ 4.00' },
    });
    expect(await getSettlement(A.id, BACK)).toMatchObject({
      cashMismatchCents: -400,
      note: 'Faltan S/ 4.00',
    });
    await expect(
      settleShift({ distributorId: A.id, shiftId: BACK, actor: AS_OWNER, count: BALANCED }),
    ).rejects.toEqual(new ShiftSettlementError('notClosing'));
  });

  it('the owner of another distributor reads nothing of it', async () => {
    await signInAs(ownerA);
    await settleShift({ distributorId: A.id, shiftId: BACK, actor: AS_OWNER, count: BALANCED });

    await signInAs(ownerB);
    await expect(getSettlement(A.id, BACK)).rejects.toBeInstanceOf(PermissionDeniedError);
  });
});
