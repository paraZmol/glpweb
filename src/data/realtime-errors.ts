import { PermissionDeniedError } from '../domain/tenancy/errors';

// Realtime Database reports its failures with an upper-case `code` (PERMISSION_DENIED), unlike
// Firestore (permission-denied): src/data/errors.ts does not know them.

/** Translates what a screen can explain; anything else is returned untouched. */
export function toRealtimeError(error: unknown): unknown {
  const code =
    typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined;
  const message = error instanceof Error ? error.message : '';
  if (code === 'PERMISSION_DENIED' || message.startsWith('PERMISSION_DENIED')) {
    return new PermissionDeniedError({ cause: error });
  }
  return error;
}

/** Runs a Realtime Database operation, translating its failure. */
export async function guardedRealtime<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    throw toRealtimeError(error);
  }
}
