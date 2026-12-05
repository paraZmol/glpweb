// Opens or closes ordering from the app for the whole platform (PLAN §11, 2026-12-05): writes
// /platform/launch = { ordersOpen, updatedAt }. The security rules refuse every app order while
// it is not `ordersOpen: true` (a missing document counts as closed); phone orders taken by the
// owner or the dispatcher never look at it. No one can write it from the app, not even a
// platform admin: this script is the only way.
//
// Opening is a decision of the plan (§11), taken once the legal steps before the launch are
// done; it is not enough on its own: the screens stay closed in every real build until the build
// switch (src/lib/launch-switch.ts) is lifted too. Closing works at once for new orders; orders
// already placed go on.
//
// It is a manual, local procedure for the person responsible for the platform. It is NOT wired
// into npm scripts, CI or the app.
//
//   node scripts/set-orders-open.mjs --project <id> --open --yes-real-project
//   node scripts/set-orders-open.mjs --project <id> --close --yes-real-project
//
// Add --dry-run to read the switch without writing. See scripts/admin-common.mjs for the safety
// pattern and for where the credentials come from (never from this repository).
//
// Against the emulators (safe; this is what the tests do, and the seed already opens it):
//   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 \
//     node scripts/set-orders-open.mjs --project demo-glpweb --close
import { pathToFileURL } from 'node:url';
import { loadAdminSdk, readArguments, resolveTarget, runAsScript } from './admin-common.mjs';

export const LAUNCH_PATH = 'platform/launch';

/**
 * Sets the switch to `open`; with `dryRun` nothing is written. Returns `{ before, after, dryRun }`:
 * `before` is false for a missing document (the rules read it as closed).
 */
export async function setOrdersOpen(sdk, open, { dryRun = false } = {}) {
  const reference = sdk.getFirestore().doc(LAUNCH_PATH);
  const stored = await reference.get();
  const before = stored.exists && stored.data().ordersOpen === true;
  if (!dryRun) {
    await reference.set({ ordersOpen: open, updatedAt: sdk.FieldValue.serverTimestamp() });
  }
  return { before, after: open, dryRun };
}

const stateOf = (open) => (open ? 'OPEN' : 'closed');

async function main(argv) {
  const options = readArguments(argv, {
    values: ['project'],
    flags: ['open', 'close', 'dry-run', 'yes-real-project'],
  });
  if (options.open === options.close) throw new Error('Say exactly one of --open or --close.');
  const target = resolveTarget({
    project: options.project,
    confirmedReal: options['yes-real-project'],
  });
  const sdk = await loadAdminSdk(options.project);
  const summary = await setOrdersOpen(sdk, options.open, { dryRun: options['dry-run'] });
  const lead = summary.dryRun ? 'DRY RUN — nothing was written. ' : '';
  process.stdout.write(
    `${lead}Orders from the app on ${target.label}: ${stateOf(summary.before)} → ` +
      `${stateOf(summary.after)}` +
      `${summary.dryRun ? ' (would be)' : ''}.\n`,
  );
}

const isCommandLine =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isCommandLine) runAsScript(main);
