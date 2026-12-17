/** How often a long open session (a driver's whole day) asks the server for a new version. */
export const UPDATE_CHECK_MS = 60 * 60 * 1000;
/** Coming back to the tab asks again, but never more than once in this time. */
export const RETURN_CHECK_MS = 10 * 60 * 1000;

interface UpdateCheckDeps {
  /** Asks the server for a new version of the worker. */
  update: () => Promise<unknown>;
  isOnline: () => boolean;
  isVisible: () => boolean;
  now: () => number;
}

/**
 * When the app asks for a new version (PLAN 7.2). A hidden tab skips the hourly check, so
 * looking at the app again asks at once, unless it asked a short while ago: a driver going
 * back and forth between WhatsApp and the app does not hit the server each time. The worker
 * was just registered, which already asked: that counts as the first check.
 */
export function createUpdateChecks({ update, isOnline, isVisible, now }: UpdateCheckDeps) {
  let lastCheckAt = now();

  const check = () => {
    if (!isVisible() || !isOnline()) return;
    lastCheckAt = now();
    update().catch(() => {
      // No answer from the server: the next check will ask again.
    });
  };

  return {
    onTick: check,
    onVisibilityChange: () => {
      if (now() - lastCheckAt >= RETURN_CHECK_MS) check();
    },
  };
}
