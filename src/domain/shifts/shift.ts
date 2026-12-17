import type { VehicleSnapshot } from '../vehicles/load';
import type { ShiftStatus } from './status';

/** Full cylinders by product id (`p00` … `p29`): what a driver takes out of the plant. */
export type Load = Readonly<Record<string, number>>;

/** The helper as it was when the shift was declared (a truck only; glp-domain §2). */
export interface HelperSnapshot {
  /** Slot, `h00` … `h29`. */
  helperId: string;
  name: string;
}

/**
 * A driver's shift (glp-domain §2), at `/distributors/{d}/shifts/{id}`. The driver declares the
 * load, the vehicle, the odometer and (truck) the helper; the owner or the dispatcher counts and
 * approves (the plant stock goes down in the same transaction) or rejects it. What was declared
 * is never overwritten: the approved load is stored apart. Out, it may be paused and resumed;
 * back, it waits in `closing` with the arrival odometer until the owner settles it (`closed`,
 * with its `ShiftSettlement` apart). Fields added in phase 5 are absent from older documents and
 * read with their default.
 */
export interface Shift {
  id: string;
  driverUid: string;
  /** The name the staff knows the driver by, copied from its member when it opened the shift. */
  driverName: string;
  status: ShiftStatus;
  /** A copy: a later change of the vehicle never rewrites a load already approved. */
  vehicle: VehicleSnapshot;
  helper: HelperSnapshot | null;
  declaredLoad: Load;
  /** Null until approved; the office may approve other quantities than the declared ones. */
  approvedLoad: Load | null;
  startOdometerKm: number;
  /** Who approved or rejected it, and when; null while it waits. */
  decidedBy: string | null;
  decidedAt: Date | null;
  /** Why it was rejected; null otherwise. */
  rejectionNote: string | null;
  /**
   * The last order given to this shift. The driver is busy while that order is still with it
   * (`WITH_DRIVER` and its `driverUid`); the order is never cleared from here, so delivering,
   * cancelling or taking the driver off frees it without writing the shift (glp-domain §1).
   */
  currentOrderId: string | null;
  /**
   * Full cylinders delivered so far, by product (PLAN 5.4, user 2026-12-15): the request that
   * marks an order delivered adds its units here, and the rules refuse more than `approvedLoad`.
   * `{}` from the opening; null in a shift opened before the counter existed (then the delivered
   * orders of the shift are counted instead).
   */
  soldLoad: Load | null;
  /** The order whose delivery last added to `soldLoad`; null until the first one. */
  lastDeliveredOrderId: string | null;
  /** Odometer when the driver came back (`closing`); null before. */
  endOdometerKm: number | null;
  /** Who brought it back to be settled, and when; null before. */
  endedBy: string | null;
  endedAt: Date | null;
  /**
   * Who paused it last, and when (privacy policy: who paused or resumed it and when; security
   * review, 2026-12-16). Null until the first pause, and in shifts paused before the field existed.
   */
  pausedBy: string | null;
  pausedAt: Date | null;
  /** Who resumed it last, and when; null until the first resume. */
  resumedBy: string | null;
  resumedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}
