import { describe, expect, it } from 'vitest';
import { BLOCK_REASON_MAX_LENGTH, CustomerBlockError } from '../../domain/customers/blocking';
import { OfflineError, PermissionDeniedError } from '../../domain/tenancy/errors';
import { describeBlockError } from './block-messages';

describe('describeBlockError', () => {
  it('explains each refusal of the domain', () => {
    const say = (reason: ConstructorParameters<typeof CustomerBlockError>[0]) =>
      describeBlockError(new CustomerBlockError(reason));
    expect(say('notAllowed')).toMatch(/titular o la central/);
    expect(say('readOnly')).toMatch(/solo lectura/);
    expect(say('noAccount')).toMatch(/por teléfono/);
    expect(say('invalidReason')).toContain(String(BLOCK_REASON_MAX_LENGTH));
  });

  it('leaves the errors of the data to the shared messages', () => {
    expect(describeBlockError(new OfflineError())).toMatch(/conexión/i);
    expect(describeBlockError(new PermissionDeniedError())).toMatch(/permiso/i);
  });
});
