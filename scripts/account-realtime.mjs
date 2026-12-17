// The live positions of an account in Realtime Database (PLAN 6.1, §11 2026-12-16), for
// scripts/delete-account.mjs. Positions are never kept as history: deleting the account removes
// its entries, its pointer and everything under the keys the deletion renews.

/**
 * The Realtime Database of the Admin SDK, or null when the script runs against the emulators
 * without the one of Realtime Database: never let that half reach the real project.
 */
export function realtimeOf(sdk, env = process.env) {
  const onEmulators = Boolean(env.FIRESTORE_EMULATOR_HOST);
  if (onEmulators && !env.FIREBASE_DATABASE_EMULATOR_HOST) return null;
  return sdk.getDatabase();
}

/** `paths` without any that lies under another one of them (a multi-path update refuses both). */
function outermost(paths) {
  const unique = [...new Set(paths)];
  return unique
    .filter((path) => !unique.some((other) => other !== path && path.startsWith(`${other}/`)))
    .sort();
}

/**
 * What to remove for `uid`: its pointer, the entries it names (position and order tracking) and
 * every old key of positions the deletion renews (`locations/{d}/{oldKey}`, the whole node, as
 * the owner's app would once the key changes). Reads 1 node.
 */
export async function planRealtime(realtime, uid, oldKeys) {
  const pointer = (await realtime.ref(`publishers/${uid}`).get()).val() ?? {};
  const paths = [`publishers/${uid}`];
  if (typeof pointer.location === 'string') paths.push(`locations/${pointer.location}/${uid}`);
  if (typeof pointer.tracking === 'string') paths.push(`orderTracking/${pointer.tracking}/${uid}`);
  for (const { distributorId, key } of oldKeys) paths.push(`locations/${distributorId}/${key}`);
  return outermost(paths);
}

/** Removes every path of the plan in one write. */
export async function removeRealtime(realtime, paths) {
  if (paths.length === 0) return;
  await realtime.ref().update(Object.fromEntries(paths.map((path) => [path, null])));
}
