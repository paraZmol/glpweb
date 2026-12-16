// Exports everything stored about one account as JSON (docs/PLAN.md 2.10, privacy policy §7:
// right of access). A manual, local procedure for the person responsible for the data, run
// only after a request was received and the identity of the person was confirmed.
//
//   node scripts/export-account.mjs --project <project-id> --uid <uid> --yes-real-project \
//     --out <path outside this repository>
//
// Without --out the JSON goes to standard output. THE RESULT IS PERSONAL DATA: the script
// refuses an --out inside this repository (it is public); send the file only to the person it
// belongs to and delete your copy afterwards. See scripts/admin-common.mjs for the safety pattern and for where the
// credentials come from.
//
// Against the emulators (safe; this is what the tests do):
//   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 \
//     node scripts/export-account.mjs --project demo-glpweb --uid seed-cliente
//
// What it includes: the sign-in account (e-mail, name, providers, dates; never the password),
// the profile, the addresses, the history of acceptances (every version of the terms and of the
// privacy policy the account accepted, and when), every membership and, for each distributor the
// account founded,
// its public profile, its control document, its private settings and the text of a note of the
// platform (private/review), every invitation tied to the e-mail of the sign-in account
// (PLAN 3.2), and every adjustment of the plant stock the account made, in any distributor, with
// the name it carries (PLAN 3.4). Orders (PLAN 4.3): the ones the account placed
// as a customer with their contact (name, phone, address and pin, kept apart from the order) and
// their log, its `liveOrders` pointers, the blocks of the account by a distributor (PLAN 4.4:
// when, by whom as a uid, from which order and the reason; the app never shows them to the
// account, but the right of access covers them), the ratings it gave to the deliveries of its
// orders (user 2026-12-13), and, as staff, the log entries it wrote (not the orders:
// they hold other customers' personal data). Shifts (PLAN 5.1–5.2): the ones it opened as a
// driver, with the copy of its name, the vehicle, the helper, the loads, the decision and who
// paused, resumed or brought it back and when (uids), and its
// `driverShifts` pointers, and the settlements of those shifts (PLAN 5.5: counts, cash,
// differences and the owner's note). Not the shifts it decided or settled as owner or
// dispatcher, nor those it paused, resumed or brought back: they are another driver's, and name
// the account only by uid (`decidedBy`, `pausedBy`, `resumedBy`, `endedBy`, `settledBy`).
import { existsSync, realpathSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  blocksOfCustomer,
  distributorIdOf,
  exportedOrders,
  ordersOfCustomer,
  ratingsOfCustomer,
  staffEntriesOf,
} from './account-orders.mjs';
import { driverShiftPointersOf, settlementsOfDriver, shiftsOfDriver } from './account-shifts.mjs';
import {
  allDocuments,
  isMissingAccount,
  loadAdminSdk,
  readArguments,
  requireUid,
  resolveTarget,
  runAsScript,
  toPlainJson,
} from './admin-common.mjs';

const REPOSITORY_ROOT = realpathSync(join(dirname(fileURLToPath(import.meta.url)), '..'));

/** The real location of `path`, following links in the part of it that already exists. */
function realLocationOf(path) {
  const absolute = resolve(path);
  if (existsSync(absolute)) return realpathSync(absolute);
  const parent = dirname(absolute);
  return parent === absolute ? absolute : join(realLocationOf(parent), basename(absolute));
}

/**
 * Where the export will be written, or a refusal: never inside this repository, which is
 * public. One `git add` away from publishing somebody's personal data is too close.
 */
export function requireOutsideRepository(out, root = REPOSITORY_ROOT) {
  const target = realLocationOf(out);
  const fromRoot = relative(root, target);
  const isInside = fromRoot === '' || (!fromRoot.startsWith('..') && !isAbsolute(fromRoot));
  if (isInside) {
    throw new Error(
      `--out "${out}" is inside this repository, which is public: an export is personal data. ` +
        'Write it to a folder outside any git repository.',
    );
  }
  return target;
}

async function signInAccount(sdk, uid) {
  try {
    const user = await sdk.getAuth().getUser(uid);
    return {
      uid: user.uid,
      email: user.email ?? null,
      emailVerified: user.emailVerified,
      displayName: user.displayName ?? null,
      phoneNumber: user.phoneNumber ?? null,
      photoUrl: user.photoURL ?? null,
      disabled: user.disabled,
      providers: user.providerData.map((provider) => provider.providerId),
      createdAt: user.metadata.creationTime ?? null,
      lastSignInAt: user.metadata.lastSignInTime ?? null,
    };
  } catch (error) {
    if (isMissingAccount(error)) return null;
    throw error;
  }
}

async function foundedDistributor(db, distributorId) {
  const base = `distributors/${distributorId}`;
  const [profile, control, settings, review] = await Promise.all([
    db.doc(base).get(),
    db.doc(`${base}/private/control`).get(),
    db.doc(`${base}/private/settings`).get(),
    db.doc(`${base}/private/review`).get(),
  ]);
  return {
    distributorId,
    publicProfile: profile.data() ?? null,
    control: control.data() ?? null,
    privateSettings: settings.data() ?? null,
    // The note of the platform to the founder (PLAN 3.2), when one waits.
    reviewNote: review.data() ?? null,
  };
}

/** Invitations tied to the address of the account (stored in lowercase), capped. */
async function invitationsFor(db, email) {
  if (email === null) return [];
  const found = await db
    .collectionGroup('invites')
    .where('email', '==', email.toLowerCase())
    .limit(500)
    .get();
  return found.docs;
}

/**
 * Adjustments of the plant stock the account made, oldest first. Sorted here: ordering in the
 * query would need one more index only for this procedure.
 */
async function stockMovementsBy(db, uid) {
  const movements = await allDocuments(
    db.collectionGroup('stockMovements').where('authorUid', '==', uid),
  );
  const timeOf = (movement) => movement.data().createdAt?.toMillis?.() ?? 0;
  return movements.sort((left, right) => timeOf(left) - timeOf(right));
}

/** Everything stored about `uid`, as plain JSON (timestamps as ISO text). */
export async function exportAccount(sdk, uid) {
  const db = sdk.getFirestore();
  const profileRef = db.doc(`users/${uid}`);
  const [account, profile, addresses, acceptances, memberships, adminGrant] = await Promise.all([
    signInAccount(sdk, uid),
    profileRef.get(),
    profileRef.collection('addresses').get(),
    profileRef.collection('acceptances').orderBy('acceptedAt').get(),
    db.collectionGroup('members').where('uid', '==', uid).get(),
    db.doc(`platformAdmins/${uid}`).get(),
  ]);
  const owned = profile.data()?.ownedDistributorIds ?? [];
  const founded = await Promise.all(owned.map((id) => foundedDistributor(db, id)));
  const invitations = await invitationsFor(db, account?.email ?? null);
  const stockMovements = await stockMovementsBy(db, uid);
  const customerOrders = await ordersOfCustomer(db, uid);
  const liveOrders = [];
  for (const distributorId of new Set(customerOrders.map(distributorIdOf))) {
    const live = await db.doc(`distributors/${distributorId}/liveOrders/${uid}`).get();
    if (live.exists) liveOrders.push({ path: live.ref.path, ...live.data() });
  }
  const blocks = await blocksOfCustomer(db, uid, customerOrders);
  const ratings = await ratingsOfCustomer(db, uid, customerOrders);
  const staffEntries = await staffEntriesOf(db, uid);
  const shifts = await shiftsOfDriver(db, uid);
  const settlements = await settlementsOfDriver(db, uid);
  const shiftPointers = await driverShiftPointersOf(
    db,
    uid,
    memberships.docs.map((member) => member.ref.parent.parent.id),
  );
  return toPlainJson({
    exportedAt: new Date().toISOString(),
    uid,
    signInAccount: account,
    profile: profile.data() ?? null,
    addresses: addresses.docs.map((address) => ({ id: address.id, ...address.data() })),
    legalAcceptances: acceptances.docs.map((entry) => ({ id: entry.id, ...entry.data() })),
    memberships: memberships.docs.map((member) => ({ path: member.ref.path, ...member.data() })),
    isPlatformAdmin: adminGrant.exists,
    invitations: invitations.map((invite) => ({ path: invite.ref.path, ...invite.data() })),
    stockAdjustments: stockMovements.map((movement) => ({
      path: movement.ref.path,
      ...movement.data(),
    })),
    orders: await exportedOrders(db, customerOrders),
    liveOrders,
    blocks: blocks.map((block) => ({ path: block.ref.path, ...block.data() })),
    ratingsGiven: ratings.map((rating) => ({ path: rating.ref.path, ...rating.data() })),
    orderLogEntriesAsStaff: staffEntries.map((entry) => ({
      path: entry.ref.path,
      ...entry.data(),
    })),
    shifts: shifts.map((shift) => ({ path: shift.ref.path, ...shift.data() })),
    driverShiftPointers: shiftPointers.map((pointer) => ({
      path: pointer.ref.path,
      ...pointer.data(),
    })),
    shiftSettlements: settlements.map((settlement) => ({
      path: settlement.ref.path,
      ...settlement.data(),
    })),
    foundedDistributors: founded.filter((entry) => entry.control?.ownerUid === uid),
  });
}

async function main(argv) {
  const options = readArguments(argv, {
    values: ['project', 'uid', 'out'],
    flags: ['yes-real-project'],
  });
  const target = resolveTarget({
    project: options.project,
    confirmedReal: options['yes-real-project'],
  });
  const uid = requireUid(options.uid);
  // Decided before anything is read: a refused destination costs no query.
  const out = options.out ? requireOutsideRepository(options.out) : null;
  const sdk = await loadAdminSdk(options.project);
  const json = `${JSON.stringify(await exportAccount(sdk, uid), null, 2)}\n`;
  if (out === null) {
    process.stdout.write(json);
    return;
  }
  writeFileSync(out, json);
  process.stderr.write(`Exported account ${uid} from ${target.label} to ${out}.\n`);
}

const isCommandLine =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isCommandLine) runAsScript(main);
