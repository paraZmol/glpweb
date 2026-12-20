import { doc, runTransaction, serverTimestamp } from 'firebase/firestore';
import type { Order } from '../domain/orders/order';
import { ShiftChangeError, ShiftNotFoundError } from '../domain/shifts/errors';
import { closingRefusal, endOdometerIssue, pauseRefusal } from '../domain/shifts/lifecycle';
import { isCarrying } from '../domain/shifts/readiness';
import type { Shift } from '../domain/shifts/shift';
import { InvalidInputError, PermissionDeniedError } from '../domain/tenancy/errors';
import { memberConverter } from './converters';
import { guarded } from './errors';
import { db } from './firebase';
import { getOrder, isWritableNow, type Transaction } from './orders-repo';
import { paths } from './paths';
import { shiftConverter } from './shift-converters';
import { getShift, type ShiftActor } from './shifts-repo';

// A shift that is out (PLAN 5.3 and 5.5, user 2026-12-15): its driver, the owner or the
// dispatcher pause and resume it, and bring it back to be settled with the arrival odometer.
// Each change is one transaction that reads the member, the control document and the shift, so
// it is judged against the status it writes over; the rules check the same.

export interface ShiftPause {
  distributorId: string;
  shiftId: string;
  actor: ShiftActor;
  /** `paused` to pause, `approved` to resume. */
  to: 'paused' | 'approved';
}

/**
 * Pauses (`approved → paused`) or resumes (`paused → approved`) a shift, signed by the actor
 * (`pausedBy`/`pausedAt` or `resumedBy`/`resumedAt`). Paused, the driver
 * takes no orders and the office cannot give it one; it still finishes the order in hand. Not
 * within `PAUSE_TOGGLE_MIN_SECONDS` of the shift's last change (`pauseWaitMs` tells the screen how
 * long; judged here with the device's clock, finally by the rules with the server's: `tooSoon`
 * too when they refuse a device whose clock runs ahead, at the cost of one more read).
 * Throws `ShiftChangeError` (`notAllowed`, `readOnly`, `notApproved`, `notPaused`, `tooSoon`),
 * `ShiftNotFoundError`, `PermissionDeniedError` or `OfflineError`. Cost: 3 reads and 1 write;
 * the rules add 2.
 */
export async function pauseShift(pause: ShiftPause): Promise<void> {
  const { distributorId: d, shiftId, actor, to } = pause;
  // The status every check this side can make passed on: a refusal then is the server's own.
  let checked: Shift['status'] | null = null;
  try {
    await guarded(() =>
      runTransaction(db, async (tx) => {
        checked = null;
        const { role, writable, shift } = await readChange(tx, d, shiftId, actor);
        const now = new Date();
        const refusal = pauseRefusal({ actorUid: actor.uid, role, writable, shift, to, now });
        if (refusal) throw new ShiftChangeError(refusal);
        checked = shift.status;
        tx.update(doc(db, paths.shift(d, shiftId)), {
          status: to,
          ...signatureOf(to, actor.uid),
          updatedAt: serverTimestamp(),
        });
      }),
    );
  } catch (error) {
    if (checked !== null && error instanceof PermissionDeniedError) {
      if (await isShiftStill(d, shiftId, checked)) throw new ShiftChangeError('tooSoon');
    }
    throw error;
  }
}

/**
 * Whether a refused pause was the wait between changes, as `isStillAt` does for "Entregado": a
 * device whose clock runs ahead passes every check here and the rules refuse it anyway. The shift
 * still in the status it was says so. One read, only after a refusal; a failed one answers no.
 * What this side cannot check also reads as a wait, and each try needs a tap: a clock running
 * behind just as the subscription ends, or a session that is not a verified Google one.
 */
async function isShiftStill(d: string, shiftId: string, status: Shift['status']): Promise<boolean> {
  try {
    return (await getShift(d, shiftId))?.status === status;
  } catch {
    return false;
  }
}

/** Who pauses or resumes, and when: the rules demand the caller and the server's time. */
function signatureOf(to: ShiftPause['to'], uid: string) {
  return to === 'paused'
    ? { pausedBy: uid, pausedAt: serverTimestamp() }
    : { resumedBy: uid, resumedAt: serverTimestamp() };
}

export interface ShiftReturn {
  distributorId: string;
  shiftId: string;
  actor: ShiftActor;
  /** The odometer when the driver came back: whole km, from the departure's up to
   * `MAX_SHIFT_KM` more. */
  endOdometerKm: number;
}

/**
 * Brings the shift back to be settled (`approved | paused → closing`, PLAN 5.5): its driver or
 * the office, with the arrival odometer, once the order it named last is no longer with the
 * driver. The order is read before the transaction (a driver can no longer read an order taken
 * from it, which then is not with it). Throws `InvalidInputError` (`endOdometerKm`),
 * `ShiftChangeError` (`notAllowed`, `readOnly`, `notOut`, `carryingOrder`), `ShiftNotFoundError`,
 * `PermissionDeniedError` or `OfflineError`. Cost: 4–5 reads and 1 write; the rules add 3–4.
 */
export async function bringShiftBack(request: ShiftReturn): Promise<void> {
  const { distributorId: d, shiftId, actor, endOdometerKm } = request;
  const seen = await getShift(d, shiftId);
  if (!seen) throw new ShiftNotFoundError();
  const lastOrder = seen.currentOrderId ? await readableOrder(d, seen.currentOrderId) : null;
  await guarded(() =>
    runTransaction(db, async (tx) => {
      const { role, writable, shift } = await readChange(tx, d, shiftId, actor);
      // Taking an order writes the shift: then this transaction runs again on the new one.
      const order = shift.currentOrderId === seen.currentOrderId ? lastOrder : undefined;
      if (order === undefined) throw new ShiftChangeError('carryingOrder');
      const carryingOrder = isCarrying(shift.driverUid, order);
      const refusal = closingRefusal({ actorUid: actor.uid, role, writable, shift, carryingOrder });
      if (refusal) throw new ShiftChangeError(refusal);
      const issue = endOdometerIssue(endOdometerKm, shift.startOdometerKm);
      if (issue) throw new InvalidInputError([{ field: 'endOdometerKm', code: issue }]);
      tx.update(doc(db, paths.shift(d, shiftId)), {
        status: 'closing',
        endOdometerKm,
        endedBy: actor.uid,
        endedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }),
  );
}

/** The member's role, whether the distributor is writable, and the shift, in that order. */
async function readChange(
  tx: Transaction,
  d: string,
  shiftId: string,
  actor: ShiftActor,
): Promise<{ role: ShiftActor['role']; writable: boolean; shift: Shift }> {
  const member = await tx.get(doc(db, paths.member(d, actor.uid)).withConverter(memberConverter));
  if (!member.exists() || !member.data().active) throw new PermissionDeniedError();
  const writable = await isWritableNow(tx, d);
  const shift = await tx.get(doc(db, paths.shift(d, shiftId)).withConverter(shiftConverter));
  if (!shift.exists()) throw new ShiftNotFoundError();
  return { role: member.data().role, writable, shift: shift.data() };
}

/** The order, or null when the caller cannot read it: a driver whose order was taken from it. */
async function readableOrder(d: string, orderId: string): Promise<Order | null> {
  try {
    return await getOrder(d, orderId);
  } catch (error) {
    if (error instanceof PermissionDeniedError) return null;
    throw error;
  }
}
