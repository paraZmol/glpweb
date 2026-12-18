import type { Transaction } from 'firebase/firestore';
import { describe, expect, it } from 'vitest';
import { OrderNotCreatedError, OrderRushError } from '../domain/orders/errors';
import { OfflineError, PermissionDeniedError } from '../domain/tenancy/errors';
import {
  CREATION_ATTEMPTS,
  type CreationRun,
  runCreation,
  type TransactionRunner,
} from './order-creation';

const firebaseError = (code: string) =>
  Object.assign(new Error(code), { name: 'FirebaseError', code });

const PERMANENT = ['permission-denied', 'invalid-argument', 'not-found', 'unauthenticated'];

/**
 * Runs `update` the way the SDK's transaction runner does: again while attempts remain and the
 * failure is a FirebaseError it deems retryable (aborted, failed-precondition, already-exists or
 * any non-permanent code, `unavailable` included); anything else ends it at once.
 */
function sdkLikeRunner(): TransactionRunner & { runs: number } {
  const runner = async (
    update: (tx: Transaction) => Promise<void>,
    { maxAttempts }: { maxAttempts: number },
  ) => {
    for (let left = maxAttempts; ; left -= 1) {
      runner.runs += 1;
      try {
        await update({} as Transaction);
        return;
      } catch (error) {
        const code = (error as { code?: unknown }).code;
        const retryable =
          (error as Error).name === 'FirebaseError' &&
          typeof code === 'string' &&
          !PERMANENT.includes(code);
        if (left <= 1 || !retryable) throw error;
      }
    }
  };
  runner.runs = 0;
  return runner;
}

const online = () => true;
const offline = () => false;
const runs = (outcomes: (CreationRun | Error)[]) => {
  let i = 0;
  return async () => {
    const outcome = outcomes[Math.min(i, outcomes.length - 1)];
    i += 1;
    if (outcome === undefined || outcome instanceof Error) throw outcome ?? new Error('no run');
    return outcome;
  };
};

describe('runCreation', () => {
  it('without signal a failed read ends it at the first run with OfflineError', async () => {
    const runner = sdkLikeRunner();
    const write = runs([firebaseError('unavailable')]);

    await expect(runCreation(runner, write, online)).rejects.toBeInstanceOf(OfflineError);
    expect(runner.runs).toBe(1);
  });

  it('a read past its deadline ends it at the first run with OfflineError', async () => {
    const runner = sdkLikeRunner();

    await expect(
      runCreation(runner, runs([firebaseError('deadline-exceeded')]), online),
    ).rejects.toBeInstanceOf(OfflineError);
    expect(runner.runs).toBe(1);
  });

  it('a device that says it is offline never reads', async () => {
    const runner = sdkLikeRunner();
    let reads = 0;

    await expect(
      runCreation(
        runner,
        async () => {
          reads += 1;
          return { takesPromotions: false };
        },
        offline,
      ),
    ).rejects.toBeInstanceOf(OfflineError);
    expect(reads).toBe(0);
    expect(runner.runs).toBe(1);
  });

  it('a commit that failed for lack of connection stops at the next run', async () => {
    let commits = 0;
    let reads = 0;
    const runner: TransactionRunner = async (update) => {
      for (;;) {
        try {
          await update({} as Transaction);
          commits += 1;
          if (commits === 1) throw firebaseError('unavailable');
          return;
        } catch (error) {
          if ((error as Error).name !== 'FirebaseError') throw error;
        }
      }
    };
    const write = async () => {
      reads += 1;
      if (reads > 1) throw firebaseError('unavailable');
      return { takesPromotions: false };
    };

    await expect(runCreation(runner, write, online)).rejects.toBeInstanceOf(OfflineError);
    expect(reads).toBe(2);
  });

  it('others changing what it read run it again up to the limit, then OrderRushError', async () => {
    const runner = sdkLikeRunner();

    await expect(
      runCreation(runner, runs([firebaseError('aborted')]), online),
    ).rejects.toBeInstanceOf(OrderRushError);
    expect(runner.runs).toBe(CREATION_ATTEMPTS);
  });

  it('contention that clears goes through', async () => {
    const runner = sdkLikeRunner();
    const write = runs([firebaseError('aborted'), { takesPromotions: true }]);

    await expect(runCreation(runner, write, online)).resolves.toBeUndefined();
    expect(runner.runs).toBe(2);
  });

  it('a refusal of an order that took promotions is read once more', async () => {
    const runner = sdkLikeRunner();
    let calls = 0;
    const write = async () => {
      calls += 1;
      if (calls === 1) {
        // The rules refused the commit after a run that took a promotion.
        return { takesPromotions: true };
      }
      return { takesPromotions: false };
    };
    let commits = 0;
    const refusingOnce: TransactionRunner = async (update, options) => {
      await runner(update, options);
      commits += 1;
      if (commits === 1) throw firebaseError('permission-denied');
    };

    await expect(runCreation(refusingOnce, write, online)).resolves.toBeUndefined();
    expect(calls).toBe(2);
  });

  it('that second reading is not tried without signal', async () => {
    let device = true;
    let calls = 0;
    const refusing: TransactionRunner = async (update) => {
      await update({} as Transaction);
      device = false;
      throw firebaseError('permission-denied');
    };
    const write = async () => {
      calls += 1;
      return { takesPromotions: true };
    };

    await expect(runCreation(refusing, write, () => device)).rejects.toBeInstanceOf(
      PermissionDeniedError,
    );
    expect(calls).toBe(1);
  });

  it('a refusal of the domain is not run again', async () => {
    const runner = sdkLikeRunner();

    await expect(
      runCreation(runner, runs([new OrderNotCreatedError('notAcceptingOrders')]), online),
    ).rejects.toBeInstanceOf(OrderNotCreatedError);
    expect(runner.runs).toBe(1);
  });
});
