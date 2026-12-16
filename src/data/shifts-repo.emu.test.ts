// PLAN 5.1–5.2 (minimum brought forward on 2026-11-22): shifts against the emulators, through the
// rules. The seed gives A a driver out on the truck (approved by the dispatcher) and B a driver
// whose shift on the motorcycle waits (p00: 3 declared; the plant of B holds 30 full of p00).
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { SEED_DISTRIBUTORS, SEED_SHIFT_IDS, SEED_USERS } from '../../tests/seed/data';
import { seedEmulators } from '../../tests/seed/seed';
import { signInAs } from '../../tests/support/emulated-session';
import { setVehicleOdometerAsAdmin } from '../../tests/support/emulator';
import { departureMovementIdOf } from '../domain/shifts/decision';
import { ShiftDecisionError, ShiftNotOpenedError } from '../domain/shifts/errors';
import { InvalidInputError, PermissionDeniedError } from '../domain/tenancy/errors';
import { signOutSession } from './auth-repo';
import { listPlantStock, listStockMovements } from './plant-stock-repo';
import {
  approveShift,
  getShift,
  getVehicleOdometerKm,
  latestShiftOf,
  listDriverShifts,
  listOpenShifts,
  openShift,
  rejectShift,
  watchOpenShifts,
} from './shifts-repo';

const { a: A, b: B } = SEED_DISTRIBUTORS;
const { ownerA, dispatcherA, driverA, ownerB, dispatcherB, driverB } = SEED_USERS;
const AS_OWNER_B = { uid: ownerB.uid, role: 'owner' } as const;
const WAITING = SEED_SHIFT_IDS.requestedB;

const fullOf = async (d: string, productId: string) =>
  (await listPlantStock(d)).find((stock) => stock.productId === productId)?.full ?? 0;

beforeEach(async () => {
  await signOutSession();
  await seedEmulators();
});

afterAll(async () => {
  await signOutSession();
});

describe('opening a shift', () => {
  it('refuses a second open shift, and opens one once the last was rejected', async () => {
    const input = { vehicleId: 'v00', helperId: null, load: { p00: 2 }, startOdometerKm: 1510 };
    await signInAs(driverB);
    await expect(openShift({ distributorId: B.id, driverUid: driverB.uid, input })).rejects.toEqual(
      new ShiftNotOpenedError('shiftOpen'),
    );

    await signInAs(dispatcherB);
    await rejectShift({
      distributorId: B.id,
      shiftId: WAITING,
      actor: { uid: dispatcherB.uid, role: 'dispatcher' },
      note: 'Falta revisar la moto',
    });

    await signInAs(driverB);
    const id = await openShift({ distributorId: B.id, driverUid: driverB.uid, input });
    expect(await latestShiftOf(B.id, driverB.uid)).toMatchObject({
      id,
      status: 'requested',
      driverName: driverB.displayName,
      vehicle: { vehicleId: 'v00', capacityCylinders: 3 },
      helper: null,
      declaredLoad: { p00: 2 },
      approvedLoad: null,
      currentOrderId: null,
    });
    expect((await listDriverShifts(B.id, driverB.uid)).map((shift) => shift.status)).toEqual([
      'requested',
      'rejected',
    ]);
  });

  it('checks the form against the fleet of the moment', async () => {
    await signInAs(dispatcherB);
    await rejectShift({
      distributorId: B.id,
      shiftId: WAITING,
      actor: { uid: dispatcherB.uid, role: 'dispatcher' },
      note: 'Otra vez',
    });

    await signInAs(driverB);
    const open = (input: Parameters<typeof openShift>[0]['input']) =>
      openShift({ distributorId: B.id, driverUid: driverB.uid, input });
    await expect(
      open({ vehicleId: 'v00', helperId: null, load: { p00: 4 }, startOdometerKm: 1 }),
    ).rejects.toEqual(new InvalidInputError([{ field: 'load', code: 'outOfRange' }]));
    await expect(
      open({ vehicleId: 'v09', helperId: null, load: { p00: 1 }, startOdometerKm: 1 }),
    ).rejects.toEqual(new InvalidInputError([{ field: 'vehicleId', code: 'required' }]));
  });

  it('is only for the driver', async () => {
    await signInAs(dispatcherA);
    const input = { vehicleId: 'v00', helperId: null, load: { p00: 1 }, startOdometerKm: 1 };

    await expect(
      openShift({ distributorId: A.id, driverUid: dispatcherA.uid, input }),
    ).rejects.toEqual(new ShiftNotOpenedError('notDriver'));
  });
});

describe('approving the departure (glp-domain §2, invariant 6)', () => {
  it('takes the approved load out of the plant in the same transaction, with its movement', async () => {
    await signInAs(ownerB);
    const before = await fullOf(B.id, 'p00');

    await approveShift({
      distributorId: B.id,
      shiftId: WAITING,
      actor: AS_OWNER_B,
      approvedLoad: { p00: 2 },
    });

    expect(await getShift(B.id, WAITING)).toMatchObject({
      status: 'approved',
      declaredLoad: { p00: 3 },
      approvedLoad: { p00: 2 },
      decidedBy: ownerB.uid,
    });
    expect(await fullOf(B.id, 'p00')).toBe(before - 2);
    const [latest] = await listStockMovements(B.id);
    expect(latest).toMatchObject({
      id: departureMovementIdOf(WAITING, 'p00'),
      kind: 'shiftOut',
      reason: 'departure',
      shiftId: WAITING,
      fullDelta: -2,
      emptyDelta: 0,
      fullAfter: before - 2,
      authorName: ownerB.displayName,
    });
    expect((await listOpenShifts(B.id)).map((shift) => shift.id)).toEqual([WAITING]);
  });

  it.each([
    ['more than the vehicle carries', { p00: 4 }, 'overCapacity', []],
    ['what the plant does not hold', { p01: 1 }, 'notEnoughPlantStock', ['p01']],
  ])('refuses %s and moves nothing', async (_case, approvedLoad, reason, productIds) => {
    await signInAs(ownerB);
    const before = await fullOf(B.id, 'p00');

    await expect(
      approveShift({ distributorId: B.id, shiftId: WAITING, actor: AS_OWNER_B, approvedLoad }),
    ).rejects.toEqual(new ShiftDecisionError(reason as never, productIds));
    expect(await fullOf(B.id, 'p00')).toBe(before);
    expect(await getShift(B.id, WAITING)).toMatchObject({ status: 'requested' });
  });

  it('decides once: the second decision is told it was already made', async () => {
    await signInAs(ownerB);
    await approveShift({
      distributorId: B.id,
      shiftId: WAITING,
      actor: AS_OWNER_B,
      approvedLoad: { p00: 1 },
    });

    await signInAs(dispatcherB);
    const actor = { uid: dispatcherB.uid, role: 'dispatcher' } as const;
    await expect(
      approveShift({ distributorId: B.id, shiftId: WAITING, actor, approvedLoad: { p00: 1 } }),
    ).rejects.toEqual(new ShiftDecisionError('notRequested'));
    await expect(
      rejectShift({ distributorId: B.id, shiftId: WAITING, actor, note: 'Tarde' }),
    ).rejects.toEqual(new ShiftDecisionError('notRequested'));
  });

  it('is never the driver (invariant 5)', async () => {
    await signInAs(driverB);

    await expect(
      approveShift({
        distributorId: B.id,
        shiftId: WAITING,
        actor: { uid: driverB.uid, role: 'driver' },
        approvedLoad: { p00: 3 },
      }),
    ).rejects.toEqual(new ShiftDecisionError('notAllowed'));
  });

  it('rejecting needs a reason', async () => {
    await signInAs(ownerB);

    await expect(
      rejectShift({ distributorId: B.id, shiftId: WAITING, actor: AS_OWNER_B, note: '  ' }),
    ).rejects.toEqual(new InvalidInputError([{ field: 'note', code: 'required' }]));
  });
});

describe('isolation between distributors', () => {
  it('the office of A neither reads nor decides a shift of B', async () => {
    await signInAs(ownerA);

    await expect(getShift(B.id, WAITING)).rejects.toBeInstanceOf(PermissionDeniedError);
    await expect(
      approveShift({
        distributorId: B.id,
        shiftId: WAITING,
        actor: { uid: ownerA.uid, role: 'owner' },
        approvedLoad: { p00: 1 },
      }),
    ).rejects.toBeInstanceOf(PermissionDeniedError);
  });

  it("a driver reads its own shift, not another driver's", async () => {
    await signInAs(driverA);

    expect(await latestShiftOf(A.id, driverA.uid)).toMatchObject({
      id: SEED_SHIFT_IDS.approvedA,
      status: 'approved',
    });
    await expect(listOpenShifts(A.id)).rejects.toBeInstanceOf(PermissionDeniedError);
  });
});

describe("the vehicle's last settled arrival (PLAN 5.1, 2026-12-16)", () => {
  it('the staff reads it, null until a shift of the vehicle is settled', async () => {
    await signInAs(driverA);
    expect(await getVehicleOdometerKm(A.id, 'v00')).toBeNull();
    await setVehicleOdometerAsAdmin(A.id, 'v00', { km: 12_067, shiftId: SEED_SHIFT_IDS.closingA });
    expect(await getVehicleOdometerKm(A.id, 'v00')).toBe(12_067);
    await signInAs(dispatcherA);
    expect(await getVehicleOdometerKm(A.id, 'v00')).toBe(12_067);
  });

  it('another distributor does not', async () => {
    await setVehicleOdometerAsAdmin(A.id, 'v00', { km: 12_067, shiftId: SEED_SHIFT_IDS.closingA });
    await signInAs(driverB);
    await expect(getVehicleOdometerKm(A.id, 'v00')).rejects.toBeInstanceOf(PermissionDeniedError);
  });
});

describe('the live list of open shifts', () => {
  it('shows a decision made by somebody else without being asked again, until it is stopped', async () => {
    await signInAs(ownerB);
    const seen: string[][] = [];
    const stop = watchOpenShifts(
      B.id,
      (shifts) => seen.push(shifts.map((shift) => shift.id)),
      () => {},
    );
    await vi.waitFor(() => expect(seen.at(-1)).toEqual([WAITING]), { timeout: 15_000 });

    await rejectShift({
      distributorId: B.id,
      shiftId: WAITING,
      actor: { uid: ownerB.uid, role: 'owner' },
      note: 'Falta revisar la moto',
    });
    await vi.waitFor(() => expect(seen.at(-1)).toEqual([]), { timeout: 15_000 });

    stop();
  });
});
