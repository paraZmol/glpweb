// The shift data of one person (PLAN 5.1–5.2, minimum of 2026-11-22), shared by
// delete-account.mjs and export-account.mjs.
//
// What counts as the person's data:
//   - A driver: its shifts (`shifts`, `driverUid`), which carry a copy of its name
//     (`driverName`), the vehicle, the helper, the loads, the odometer and the decision; and its
//     pointer `driverShifts/{uid}` in each distributor (`{ shiftId, updatedAt }`); and the
//     settlements of its shifts (`shiftSettlements`, PLAN 5.5: `driverUid`, the counts, the
//     cash, the differences and the owner's note; uids only, no names).
//   - A helper (PLAN 3.2): no account, only a name the owner typed in `helpers/{hNN}`, copied into
//     every shift it went out on (`helper.name`).
// A shift is kept when its driver or helper goes, as the record of the plant stock that left with
// it (privacy policy §6), the same as an adjustment of the stock: only the copies of the name
// become "Cuenta eliminada", and the uid or the slot stays (a code that no longer names anybody).
// So do the uids of who decided, paused, resumed or brought back a shift (`decidedBy`, `pausedBy`,
// `resumedBy`, `endedBy`, security review 2026-12-16): codes, never names, left as they are.
// A settlement is kept as it is, uid and note included: it carries no name, and it is the record
// of the stock and the cash the shift brought back (legal review, 2026-12-15). The pointers
// `helperShifts/{hNN}` and `vehicleOdometers/{vNN}` hold no personal data.
//
// Queries: shifts.driverUid == uid and shiftSettlements.driverUid == uid (collection group: field
// overrides in firebase/firestore.indexes.json); shifts of one distributor with helper.helperId == hNN
// (single field, automatic).
import { allDocuments } from './admin-common.mjs';
import { DELETED_ACCOUNT_NAME } from './account-orders.mjs';

/** Writes per batch (a batch takes 500). */
const BATCH_SIZE = 400;

/** The shifts a driver opened, in any distributor, oldest first. */
export async function shiftsOfDriver(db, uid) {
  const shifts = await allDocuments(db.collectionGroup('shifts').where('driverUid', '==', uid));
  const timeOf = (shift) => shift.data().createdAt?.toMillis?.() ?? 0;
  return shifts.sort((left, right) => timeOf(left) - timeOf(right));
}

/** The settlements of the shifts a driver opened, in any distributor, oldest first. */
export async function settlementsOfDriver(db, uid) {
  const settlements = await allDocuments(
    db.collectionGroup('shiftSettlements').where('driverUid', '==', uid),
  );
  const timeOf = (settlement) => settlement.data().settledAt?.toMillis?.() ?? 0;
  return settlements.sort((left, right) => timeOf(left) - timeOf(right));
}

/** The `driverShifts/{uid}` pointers of the account, one per distributor it is a member of. */
export async function driverShiftPointersOf(db, uid, distributorIds) {
  const pointers = await Promise.all(
    [...new Set(distributorIds)].map((d) => db.doc(`distributors/${d}/driverShifts/${uid}`).get()),
  );
  return pointers.filter((pointer) => pointer.exists);
}

/** Applies `{ ref, data }` updates in batches of their own. */
export async function applyUpdates(db, updates) {
  for (let start = 0; start < updates.length; start += BATCH_SIZE) {
    const batch = db.batch();
    for (const { ref, data } of updates.slice(start, start + BATCH_SIZE)) batch.update(ref, data);
    await batch.commit();
  }
}

/** The shifts that still carry the driver's name, with the update that replaces it. */
export function driverNameUpdates(shifts) {
  return shifts
    .filter((shift) => shift.data().driverName !== DELETED_ACCOUNT_NAME)
    .map((shift) => ({ ref: shift.ref, data: { driverName: DELETED_ACCOUNT_NAME } }));
}

/**
 * A helper leaves (PLAN 3.2: helpers have no account, so this goes by distributor and slot): its
 * slot keeps "Cuenta eliminada" switched off (slots are never deleted: shifts name them), and
 * every shift it went out on loses the copy of its name. With `dryRun` nothing is written.
 */
export async function forgetHelper(sdk, distributorId, helperId, { dryRun = false } = {}) {
  if (!/^h[012][0-9]$/.test(helperId)) {
    throw new Error(`--helper "${helperId}" is not a helper slot (h00 … h29).`);
  }
  const db = sdk.getFirestore();
  const helperRef = db.doc(`distributors/${distributorId}/helpers/${helperId}`);
  const [helper, shifts] = await Promise.all([
    helperRef.get(),
    allDocuments(
      db
        .collection(`distributors/${distributorId}/shifts`)
        .where('helper.helperId', '==', helperId),
    ),
  ]);
  const named = shifts.filter((shift) => shift.data().helper?.name !== DELETED_ACCOUNT_NAME);
  const renamesHelper = helper.exists && helper.data().name !== DELETED_ACCOUNT_NAME;
  if (!dryRun) {
    if (helper.exists) {
      await helperRef.update({
        name: DELETED_ACCOUNT_NAME,
        active: false,
        updatedAt: sdk.FieldValue.serverTimestamp(),
      });
    }
    await applyUpdates(
      db,
      named.map((shift) => ({ ref: shift.ref, data: { 'helper.name': DELETED_ACCOUNT_NAME } })),
    );
  }
  return {
    distributorId,
    helperId,
    dryRun,
    helperFound: helper.exists,
    helperRenamed: renamesHelper,
    shiftsRenamed: named.map((shift) => shift.ref.path),
  };
}
