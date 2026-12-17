// Deletes one account and removes or anonymises its personal data (docs/PLAN.md 2.10, privacy
// policy §6 and §7). The app cannot do this: the security rules do not let a profile be deleted
// and nobody but a platform procedure may touch the documents of other distributors.
//
// It is a manual, local procedure for the person responsible for the data, run only after a
// request was received and the identity of the person was confirmed. Write the request down in
// the register of requests (kept outside this repository) before running it.
//
//   node scripts/delete-account.mjs --project <project-id> --uid <uid> --dry-run
//   node scripts/delete-account.mjs --project <project-id> --uid <uid> --yes-real-project
//   (add --email <address> when the sign-in account is already gone: see step 5)
//
// A helper (PLAN 3.2) has no account: it goes by distributor and slot, with step 8 only:
//   node scripts/delete-account.mjs --project <project-id> --distributor <d> --helper <hNN> --dry-run
//
// Always run it with --dry-run first and read what it would do. See scripts/admin-common.mjs
// for the safety pattern and for where the credentials come from (never from this repository).
//
// Against the emulators (safe; this is what the tests do):
//   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 \
//     node scripts/delete-account.mjs --project demo-glpweb --uid seed-cliente
//
// What it does, in this order:
//   1. /users/{uid}, its addresses and its history of acceptances (/acceptances): deleted.
//      The history is the proof that the person accepted each version of the terms and of the
//      privacy policy; it goes with the account. If a claim is open, export it first
//      (scripts/export-account.mjs) and keep that copy with the register of requests.
//   2. /platformAdmins/{uid}: deleted.
//   3. Every /distributors/{d}/members/{uid}: kept (orders and shifts will point at it), with the
//      name replaced by "Cuenta eliminada" and `active: false`. Where it was active, the key of
//      the live positions (`trackingKeys/current`, PLAN 6.1) is renewed, as the rules demand of
//      the app when someone is switched off; `rotatedBy` is then the uid of the deleted account.
//   4. Every distributor the account founded: suspended and unlisted (control document and
//      public flag), and the founder's name, phone and e-mail emptied in private/settings,
//      together with the RUC, the legal name and the record number. The text of a note of the
//      platform to the founder (private/review, PLAN 3.2) is deleted: it may talk about the RUC.
//      The public business data stays. DECIDE WITH THE PERSON FIRST what happens to the
//      distributor (privacy policy §7): if it should keep working, do not run this script yet.
//   5. Invitations (PLAN 3.2): every invitation tied to the e-mail of the account — still
//      waiting: deleted (an invitation without its e-mail would work for anyone with the link);
//      used or revoked: the e-mail emptied. Every invitation the account created stops working:
//      the rules honour an invitation only while its author is an active owner, and step 3
//      switches that member off (PLAN §11, 2026-10-16). The copy of its name (`invitedByName`)
//      still becomes "Cuenta eliminada", for whoever opens such a link. The e-mail comes
//      from the sign-in account; once that is gone, pass it with --email.
//   6. The log of the plant stock (PLAN 3.4): in every adjustment the account made, in any
//      distributor, the copy of its name (`authorName`) becomes "Cuenta eliminada". The
//      adjustment itself stays, as the record of how the stock changed (privacy policy §6), and
//      so does `authorUid`, like the uid of a membership or the `createdBy` of an invitation: a
//      code that no longer belongs to any account. The rules never let the app edit a movement;
//      only this procedure does.
//   7. Orders (PLAN 4.3, privacy policy §6: orders may be kept anonymised): of every order the
//      account placed as a customer, in any distributor, the contact (`orderContacts/{orderId}`:
//      name, phone, address, reference and pin; apart from the order since 2026-11-22) is
//      deleted, and so is every note in its log (also that of a cancellation). The order keeps
//      only the zone of the address (a cell of about a kilometre), the lines, amounts, payment,
//      dates, states and the uid (reports count them). Its `liveOrders/{uid}` pointers are
//      deleted, and so are its blocks (`blockedCustomers/{uid}`, PLAN 4.4): the uid never signs
//      in again, so they protect nothing, and their reason is a note about the person. A phone
//      order has no account and is not touched. The log entries a member of
//      staff wrote hold only its uid and role (no name), so there is nothing to replace in them.
//   8. Shifts (PLAN 5.1–5.2): in every shift the account opened as a driver, in any distributor,
//      the copy of its name (`driverName`) becomes "Cuenta eliminada"; the shift stays, as the
//      record of the stock that left the plant with it, and so does `driverUid`, like the uids
//      of who decided, paused, resumed or brought back a shift, in its shifts or another driver's
//      (`decidedBy`, `pausedBy`, `resumedBy`, `endedBy`: codes, never names). Its
//      `driverShifts/{uid}` pointers are deleted (step 3 switches the member off: it opens no
//      other shift). A helper has no account: see `--helper` above (its slot and the copies of
//      its name in shifts become "Cuenta eliminada"). The settlements of its shifts
//      (`shiftSettlements`, PLAN 5.5) are kept untouched, `driverUid` and the owner's note
//      included: they carry no name and are the record of the stock and cash it brought back
//      (legal review, 2026-12-15); the script only counts them. The return movements of a
//      settlement it made as owner carry its name like any movement: step 6 replaces it.
//   9. Live positions in Realtime Database (PLAN 6.1, §11 2026-12-16): its pointer
//      (`publishers/{uid}`), the entries it names (its position and its order tracking) and,
//      for every key step 3 renews, everything left under the old key. Positions are never
//      kept. Against the emulators this needs FIREBASE_DATABASE_EMULATOR_HOST too; without it
//      the step is skipped (and says so), never sent to the real project.
//  10. The Firebase Auth account: deleted.
// Steps 1 to 5, and the pointers of step 8, are one atomic batch. Steps 6, 7 and 8 follow in
// batches of their own, because an account may have made more adjustments than one batch can
// hold, then step 9 in one write of Realtime Database; they run before step 10, so if it stops halfway the account is still there and running
// the script again finishes it. The script can be run again: it tolerates what is already gone.
//
// What it cannot do: a session of that account that is still open keeps a valid token for up to
// one hour and could write a new profile, address or stock adjustment in that time (until step 3
// commits, an active member may still adjust the stock). RUN THE SCRIPT AGAIN AFTER
// ONE HOUR; it should report nothing left to delete.
import { pathToFileURL } from 'node:url';
import { DELETED_ACCOUNT_NAME, ordersOfCustomer, planCustomerOrders } from './account-orders.mjs';
import {
  applyUpdates,
  driverNameUpdates,
  driverShiftPointersOf,
  settlementsOfDriver,
  forgetHelper,
  shiftsOfDriver,
} from './account-shifts.mjs';
import { planRealtime, realtimeOf, removeRealtime } from './account-realtime.mjs';
import {
  allDocuments,
  isMissingAccount,
  loadAdminSdk,
  readArguments,
  requireDistributorId,
  requireUid,
  resolveTarget,
  runAsScript,
} from './admin-common.mjs';

export { DELETED_ACCOUNT_NAME };

/** Writes per batch when renaming the author of stock adjustments (a batch takes 500). */
const RENAME_BATCH_SIZE = 400;

/** Ids of the distributors the account founded, from its profile and from its owner roles. */
async function foundedDistributorIds(db, uid, profile, memberships) {
  const claimed = profile.exists ? (profile.data().ownedDistributorIds ?? []) : [];
  const owned = memberships.docs
    .filter((member) => member.data().role === 'owner')
    .map((member) => member.data().distributorId);
  const candidates = [...new Set([...claimed, ...owned])].filter((id) => typeof id === 'string');
  const controls = await Promise.all(
    candidates.map((id) => db.doc(`distributors/${id}/private/control`).get()),
  );
  return candidates.filter((_, index) => controls[index].data()?.ownerUid === uid);
}

/** Staff other than the founder, so the summary says who is left in a suspended distributor. */
async function otherActiveMembers(db, distributorId, uid) {
  const members = await db.collection(`distributors/${distributorId}/members`).limit(100).get();
  return members.docs.filter((member) => member.id !== uid && member.data().active === true).length;
}

function suspendDistributor({ sdk, db, batch }, distributorId, existing) {
  const now = sdk.FieldValue.serverTimestamp();
  const base = `distributors/${distributorId}`;
  batch.update(db.doc(`${base}/private/control`), { status: 'suspended', updatedAt: now });
  if (existing.profile) batch.update(db.doc(base), { acceptingOrders: false, updatedAt: now });
  if (existing.settings) {
    batch.update(db.doc(`${base}/private/settings`), {
      ownerName: DELETED_ACCOUNT_NAME,
      ownerPhone: '',
      ownerEmail: '',
      // The RUC of a natural person carries its identity document, and the legal name may be
      // the person's own: the verification data goes with the founder (PLAN 2.11).
      taxId: '',
      legalName: '',
      hydrocarbonsRegistry: '',
      founderDeletedAt: now,
      updatedAt: now,
    });
  }
}

/** The address invitations are tied to: lowercase, as the app stores it (`normalizeInviteEmail`). */
async function emailOf(sdk, uid, typed) {
  if (typed) {
    if (!/^[^@\s]+@[^@\s]+$/.test(typed)) throw new Error(`--email "${typed}" is not an address.`);
    return typed.trim().toLowerCase();
  }
  try {
    const user = await sdk.getAuth().getUser(uid);
    return user.email ? user.email.toLowerCase() : null;
  } catch (error) {
    if (isMissingAccount(error)) return null;
    throw error;
  }
}

/** Invitations tied to the address, and the ones the account created (both capped). */
async function invitationsOf(db, uid, email) {
  const [forEmail, created] = await Promise.all([
    email === null
      ? { docs: [] }
      : db.collectionGroup('invites').where('email', '==', email).limit(500).get(),
    db.collectionGroup('invites').where('createdBy', '==', uid).limit(500).get(),
  ]);
  return { forEmail: forEmail.docs, created: created.docs };
}

/**
 * A new key of the live positions of the member's distributor (PLAN 6.1): the account's old one
 * reaches nothing new. The generator of automatic ids, like the app's `newTrackingKey`.
 */
function renewTrackingKey({ db, batch, now }, member, uid) {
  const distributor = member.ref.parent.parent;
  batch.set(distributor.collection('trackingKeys').doc('current'), {
    key: db.collection('keys').doc().id,
    rotatedAt: now,
    rotatedBy: uid,
  });
}

/** The current key of positions of each distributor where the member is active, if any. */
async function oldLocationsKeysOf(activeMemberships) {
  const keys = await Promise.all(
    activeMemberships.map(async (member) => {
      const distributor = member.ref.parent.parent;
      const current = await distributor.collection('trackingKeys').doc('current').get();
      const key = current.exists ? current.data().key : null;
      return typeof key === 'string' && /^[A-Za-z0-9]{20}$/.test(key)
        ? { distributorId: distributor.id, key }
        : null;
    }),
  );
  return keys.filter((key) => key !== null);
}

function clearInvitations({ batch, now }, invitations) {
  const deleted = [];
  const emptied = [];
  for (const invite of invitations.forEmail) {
    if (invite.data().status === 'pending') {
      batch.delete(invite.ref);
      deleted.push(invite.ref.path);
    } else {
      batch.update(invite.ref, { email: null, updatedAt: now });
      emptied.push(invite.ref.path);
    }
  }
  const renamed = invitations.created
    .filter((invite) => typeof invite.data().invitedByName === 'string')
    .filter((invite) => !deleted.includes(invite.ref.path));
  for (const invite of renamed) {
    batch.update(invite.ref, { invitedByName: DELETED_ACCOUNT_NAME });
  }
  return { deleted, emptied, renamed: renamed.map((invite) => invite.ref.path) };
}

/** Adjustments of the plant stock made by the account that still carry its name. */
async function namedStockMovementsOf(db, uid) {
  const movements = await allDocuments(
    db.collectionGroup('stockMovements').where('authorUid', '==', uid),
  );
  return movements.filter((movement) => movement.data().authorName !== DELETED_ACCOUNT_NAME);
}

/** Replaces the author's name in each movement, in batches: the movement itself stays. */
async function renameStockMovementAuthor(db, movements) {
  for (let start = 0; start < movements.length; start += RENAME_BATCH_SIZE) {
    const batch = db.batch();
    for (const movement of movements.slice(start, start + RENAME_BATCH_SIZE)) {
      batch.update(movement.ref, { authorName: DELETED_ACCOUNT_NAME });
    }
    await batch.commit();
  }
}

/** Applies the writes of the orders in batches of their own. */
async function clearOrders(db, plan) {
  await applyUpdates(db, plan.updates);
  for (let start = 0; start < plan.deletes.length; start += RENAME_BATCH_SIZE) {
    const batch = db.batch();
    for (const ref of plan.deletes.slice(start, start + RENAME_BATCH_SIZE)) batch.delete(ref);
    await batch.commit();
  }
}

async function deleteAuthAccount(sdk, uid) {
  try {
    await sdk.getAuth().deleteUser(uid);
    return 'deleted';
  } catch (error) {
    if (isMissingAccount(error)) return 'already gone';
    throw error;
  }
}

/**
 * Deletes or anonymises everything of `uid`. With `dryRun` nothing is written and the summary
 * says what would be done. Returns the summary.
 */
export async function deleteAccount(sdk, uid, options = {}) {
  const realtime = realtimeOf(sdk);
  try {
    return await deleteAccountWith(sdk, realtime, uid, options);
  } finally {
    // An open connection of Realtime Database would keep the script running.
    await realtime?.goOffline();
  }
}

async function deleteAccountWith(
  sdk,
  realtime,
  uid,
  { dryRun = false, email: typedEmail = null } = {},
) {
  const db = sdk.getFirestore();
  const email = await emailOf(sdk, uid, typedEmail);
  const profileRef = db.doc(`users/${uid}`);
  const [profile, addresses, acceptances, memberships, adminGrant] = await Promise.all([
    profileRef.get(),
    profileRef.collection('addresses').get(),
    profileRef.collection('acceptances').get(),
    db.collectionGroup('members').where('uid', '==', uid).get(),
    db.doc(`platformAdmins/${uid}`).get(),
  ]);
  const founded = await foundedDistributorIds(db, uid, profile, memberships);
  const invitations = await invitationsOf(db, uid, email);
  const stockMovements = await namedStockMovementsOf(db, uid);
  const orderPlan = await planCustomerOrders(db, uid, await ordersOfCustomer(db, uid));
  const shiftRenames = driverNameUpdates(await shiftsOfDriver(db, uid));
  const settlementsKept = await settlementsOfDriver(db, uid);
  const shiftPointers = await driverShiftPointersOf(
    db,
    uid,
    memberships.docs.map((member) => member.ref.parent.parent.id),
  );

  const activeMemberships = memberships.docs.filter((member) => member.data().active === true);
  const oldKeys = await oldLocationsKeysOf(activeMemberships);
  const realtimePaths = realtime ? await planRealtime(realtime, uid, oldKeys) : null;

  const batch = db.batch();
  const now = sdk.FieldValue.serverTimestamp();
  const suspended = [];
  for (const distributorId of founded) {
    const base = `distributors/${distributorId}`;
    const [publicProfile, settings, review] = await Promise.all([
      db.doc(base).get(),
      db.doc(`${base}/private/settings`).get(),
      db.doc(`${base}/private/review`).get(),
    ]);
    const existing = { profile: publicProfile.exists, settings: settings.exists };
    suspendDistributor({ sdk, db, batch }, distributorId, existing);
    if (review.exists) batch.delete(review.ref);
    suspended.push({
      distributorId,
      reviewNoteDeleted: review.exists,
      otherActiveMembers: await otherActiveMembers(db, distributorId, uid),
    });
  }
  const invites = clearInvitations({ batch, now }, invitations);
  for (const member of memberships.docs) {
    batch.update(member.ref, { displayName: DELETED_ACCOUNT_NAME, active: false, updatedAt: now });
    if (member.data().active === true) renewTrackingKey({ db, batch, now }, member, uid);
  }
  for (const pointer of shiftPointers) batch.delete(pointer.ref);
  for (const address of addresses.docs) batch.delete(address.ref);
  for (const acceptance of acceptances.docs) batch.delete(acceptance.ref);
  if (profile.exists) batch.delete(profileRef);
  if (adminGrant.exists) batch.delete(adminGrant.ref);

  if (!dryRun) {
    await batch.commit();
    await renameStockMovementAuthor(db, stockMovements);
    await clearOrders(db, orderPlan);
    await applyUpdates(db, shiftRenames);
    if (realtime) await removeRealtime(realtime, realtimePaths);
  }
  return {
    uid,
    dryRun,
    profileDeleted: profile.exists,
    addressesDeleted: addresses.size,
    acceptancesDeleted: acceptances.size,
    platformAdminRevoked: adminGrant.exists,
    membershipsAnonymised: memberships.docs.map((member) => member.ref.path),
    distributorsSuspended: suspended,
    email,
    invitationsDeleted: invites.deleted,
    invitationsEmptied: invites.emptied,
    invitationsRenamed: invites.renamed,
    stockMovementsRenamed: stockMovements.map((movement) => movement.ref.path),
    orderContactsDeleted: orderPlan.contactsDeleted,
    orderNotesRemoved: orderPlan.updates.length,
    liveOrdersDeleted: orderPlan.liveOrders.map((ref) => ref.path),
    blocksDeleted: orderPlan.blocks.map((ref) => ref.path),
    shiftsRenamed: shiftRenames.map(({ ref }) => ref.path),
    driverShiftPointersDeleted: shiftPointers.map((pointer) => pointer.ref.path),
    settlementsKept: settlementsKept.map((settlement) => settlement.ref.path),
    realtimeRemoved: realtimePaths,
    authAccount: dryRun ? 'not touched (dry run)' : await deleteAuthAccount(sdk, uid),
  };
}

function describe(summary, label) {
  const verb = summary.dryRun ? 'WOULD BE' : 'was';
  const lines = [
    `${summary.dryRun ? 'DRY RUN — nothing was written. ' : ''}Account ${summary.uid} on ${label}:`,
    `  profile ${verb} deleted: ${summary.profileDeleted ? 'yes' : 'there was none'}`,
    `  addresses deleted: ${summary.addressesDeleted}`,
    `  history of acceptances, entries deleted: ${summary.acceptancesDeleted}`,
    `  platform admin grant removed: ${summary.platformAdminRevoked ? 'yes' : 'there was none'}`,
    `  memberships anonymised and deactivated: ${summary.membershipsAnonymised.length}`,
    ...summary.membershipsAnonymised.map((path) => `    - ${path}`),
    `  distributors suspended, unlisted and stripped of the founder's data: ${summary.distributorsSuspended.length}`,
    ...summary.distributorsSuspended.map(
      ({ distributorId, otherActiveMembers: others, reviewNoteDeleted }) =>
        `    - ${distributorId} (${others} other active member(s) are left with a read-only distributor${reviewNoteDeleted ? '; note of the platform deleted' : ''})`,
    ),
    summary.email === null
      ? '  invitations tied to its e-mail: UNKNOWN — no sign-in account left; re-run with --email'
      : `  waiting invitations tied to its e-mail, deleted: ${summary.invitationsDeleted.length}`,
    ...summary.invitationsDeleted.map((path) => `    - ${path}`),
    `  used or revoked invitations, e-mail emptied: ${summary.invitationsEmptied.length}`,
    ...summary.invitationsEmptied.map((path) => `    - ${path}`),
    `  invitations it created, its name replaced: ${summary.invitationsRenamed.length}`,
    `  stock adjustments it made, its name replaced: ${summary.stockMovementsRenamed.length}`,
    `  contacts of the orders it placed (name, phone, address, pin), deleted: ${summary.orderContactsDeleted}`,
    `  notes removed from the logs of those orders: ${summary.orderNotesRemoved}`,
    `  live-order pointers deleted: ${summary.liveOrdersDeleted.length}`,
    `  blocks of the account by a distributor, deleted: ${summary.blocksDeleted.length}`,
    `  shifts it drove, its name replaced: ${summary.shiftsRenamed.length}`,
    `  shift pointers deleted: ${summary.driverShiftPointersDeleted.length}`,
    `  settlements of its shifts, kept as they are (no name in them): ${summary.settlementsKept.length}`,
    summary.realtimeRemoved === null
      ? '  live positions in Realtime Database: SKIPPED — set FIREBASE_DATABASE_EMULATOR_HOST too'
      : `  live positions in Realtime Database, nodes removed: ${summary.realtimeRemoved.length}`,
    ...(summary.realtimeRemoved ?? []).map((path) => `    - ${path}`),
    `  sign-in account: ${summary.authAccount}`,
  ];
  if (!summary.dryRun) {
    lines.push(
      'Run this script again after one hour: a session that was still open could have written',
      'a new profile, address, acceptance or stock adjustment meanwhile. It should then report',
      'nothing left to delete.',
    );
  }
  return `${lines.join('\n')}\n`;
}

function describeHelper(summary, label) {
  const verb = summary.dryRun ? 'WOULD BE' : 'was';
  const done = summary.helperFound ? 'already done' : 'there is no such helper';
  const lines = [
    `${summary.dryRun ? 'DRY RUN — nothing was written. ' : ''}Helper ${summary.helperId} of ${summary.distributorId} on ${label}:`,
    `  slot ${verb} renamed and switched off: ${summary.helperRenamed ? 'yes' : done}`,
    `  shifts it went out on, its name replaced: ${summary.shiftsRenamed.length}`,
  ];
  return `${lines.join('\n')}\n`;
}

async function main(argv) {
  const options = readArguments(argv, {
    values: ['project', 'uid', 'email', 'distributor', 'helper'],
    flags: ['dry-run', 'yes-real-project'],
  });
  const target = resolveTarget({
    project: options.project,
    confirmedReal: options['yes-real-project'],
  });
  if (options.helper !== null) {
    if (options.uid !== null) throw new Error('Pass --uid or --helper, not both.');
    const distributorId = requireDistributorId(options.distributor);
    const sdk = await loadAdminSdk(options.project);
    const summary = await forgetHelper(sdk, distributorId, options.helper, {
      dryRun: options['dry-run'],
    });
    process.stdout.write(describeHelper(summary, target.label));
    return;
  }
  // Never delete by an e-mail typed from memory: only a uid copied from the console passes.
  const uid = requireUid(options.uid);
  const sdk = await loadAdminSdk(options.project);
  const summary = await deleteAccount(sdk, uid, {
    dryRun: options['dry-run'],
    email: options.email,
  });
  process.stdout.write(describe(summary, target.label));
}

const isCommandLine =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isCommandLine) runAsScript(main);
