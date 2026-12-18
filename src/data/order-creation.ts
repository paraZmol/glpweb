import type { Transaction } from 'firebase/firestore';
import { OrderRushError } from '../domain/orders/errors';
import { OfflineError, PermissionDeniedError } from '../domain/tenancy/errors';
import { firebaseCodeOf, guarded, isOfflineFailure } from './errors';

/** What one run of a creation transaction wrote: whether it took promotions. */
export interface CreationRun {
  takesPromotions: boolean;
}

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
 * - It took a promotion and the rules refused it: they judge the promotion as it is when the
 *   write arrives, before a stale reading can make it run again, so a promotion whose last units
 *   others took at that moment is refused as permission-denied. It runs once more, reading
 *   again: then it says `PricesChangedError` (the total without those units), succeeds, or the
 *   refusal stands (it was not the promotion).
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
  write: (tx: Transaction) => Promise<CreationRun>,
  isOnline: () => boolean = deviceIsOnline,
): Promise<void> {
  for (let attempt = 1; ; attempt += 1) {
    let run: CreationRun = { takesPromotions: false };
    try {
      await guarded(() =>
        runner(
          async (tx) => {
            if (!isOnline()) throw new OfflineError();
            try {
              run = await write(tx);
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
      const mayBeTheLastUnits = error instanceof PermissionDeniedError && run.takesPromotions;
      if (!mayBeTheLastUnits || attempt > 1 || !isOnline()) throw error;
    }
  }
}

function deviceIsOnline(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine !== false;
}
