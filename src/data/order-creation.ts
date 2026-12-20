import type { Transaction } from 'firebase/firestore';
import { OrderRushError } from '../domain/orders/errors';
import { OfflineError, PermissionDeniedError } from '../domain/tenancy/errors';
import { firebaseCodeOf, guarded, isOfflineFailure } from './errors';

/** `runTransaction` bound to the app's Firestore (a stand-in in the unit tests). */
export type TransactionRunner = (
  update: (tx: Transaction) => Promise<void>,
  options: { maxAttempts: number },
) => Promise<void>;

/**
 * Runs of a creation transaction before it gives up because others keep writing the same
 * documents (a promotion many take at once). The SDK's default is 5; 25 orders taking the same
 * promotion at the same moment needed 80 runs between them (measured 2026-12-17).
 */
export const CREATION_ATTEMPTS = 10;

/** What the server answers when a transaction kept finding its reads changed by others. */
const CROWDED_CODES = ['aborted', 'failed-precondition'];

/**
 * Runs the transaction that creates an order (PLAN §11, 2026-12-17). Two answers of a crowded
 * moment are told apart from a real refusal:
 * - Others kept changing what it read (a promotion many take at once) and the runs ran out:
 *   `OrderRushError`, "try again in a few seconds".
 * - The rules refused it. They judge what is stored when the write arrives, before a stale
 *   reading can make it run again: a promotion whose last units others took at that moment is
 *   refused as permission-denied. A read the rules make can also fail under load and refuse the
 *   same way (the emulator's "Service call error" on `get`, seen when the flows ran ten times
 *   over, 2026-12-18). So a refusal runs once more, reading again: then it says
 *   `PricesChangedError` (the total without those units), succeeds, or the refusal stands.
 *
 * The extra runs are for contention only. The SDK also runs a transaction again, with a growing
 * wait (1 s, 1.5 s, 2.25 s…), when a read fails for lack of connection; over 10 runs that added up
 * to more than a minute of "Enviando tu pedido…" with the signal gone (CI 2026-12-17). So without
 * a connection a run stops at once with `OfflineError`, which the SDK does not run again: the
 * device says it is offline, or a read failed as `unavailable`/`deadline-exceeded`. A commit
 * that failed that way is run again by the SDK, and that run stops at its first read.
 */
export async function runCreation(
  runner: TransactionRunner,
  write: (tx: Transaction) => Promise<void>,
  isOnline: () => boolean = deviceIsOnline,
): Promise<void> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      await guarded(() =>
        runner(
          async (tx) => {
            if (!isOnline()) throw new OfflineError();
            try {
              await write(tx);
            } catch (error) {
              if (isOfflineFailure(error)) throw new OfflineError({ cause: error });
              throw error;
            }
          },
          { maxAttempts: CREATION_ATTEMPTS },
        ),
      );
      return;
    } catch (error) {
      if (CROWDED_CODES.includes(firebaseCodeOf(error) ?? '')) {
        throw new OrderRushError({ cause: error });
      }
      const refused = error instanceof PermissionDeniedError;
      if (!refused || attempt > 1 || !isOnline()) throw error;
    }
  }
}

function deviceIsOnline(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine !== false;
}
