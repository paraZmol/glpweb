import { describe, expect, it } from 'vitest';
import {
  BLOCK_REASON_MAX_LENGTH,
  blockRefusal,
  canBlockCustomers,
  isBlockReason,
  normalizeBlockReason,
  unblockRefusal,
} from './blocking';

const ATTEMPT = {
  role: 'dispatcher',
  customerUid: 'customer',
  reason: null,
} as const;

describe('canBlockCustomers', () => {
  it('lets the owner and the dispatcher, never the driver', () => {
    expect(canBlockCustomers('owner')).toBe(true);
    expect(canBlockCustomers('dispatcher')).toBe(true);
    expect(canBlockCustomers('driver')).toBe(false);
  });
});

describe('normalizeBlockReason', () => {
  it('trims, and reads an empty reason as none', () => {
    expect(normalizeBlockReason('  Pidió y no estaba  ')).toBe('Pidió y no estaba');
    expect(normalizeBlockReason('   ')).toBeNull();
    expect(normalizeBlockReason('')).toBeNull();
  });
});

describe('isBlockReason', () => {
  it(`takes visible text up to ${BLOCK_REASON_MAX_LENGTH} characters`, () => {
    expect(isBlockReason('Pedidos falsos')).toBe(true);
    expect(isBlockReason('a'.repeat(BLOCK_REASON_MAX_LENGTH))).toBe(true);
    expect(isBlockReason('a'.repeat(BLOCK_REASON_MAX_LENGTH + 1))).toBe(false);
    expect(isBlockReason('...')).toBe(false);
    expect(isBlockReason('a\u200bb')).toBe(false);
  });
});

describe('blockRefusal', () => {
  it('blocks the account of an app order, with or without a reason', () => {
    expect(blockRefusal(ATTEMPT)).toBeNull();
    expect(blockRefusal({ ...ATTEMPT, role: 'owner', reason: 'No pagó' })).toBeNull();
  });

  it('refuses a driver, a phone order and an invalid reason', () => {
    expect(blockRefusal({ ...ATTEMPT, role: 'driver' })).toBe('notAllowed');
    expect(blockRefusal({ ...ATTEMPT, customerUid: null })).toBe('noAccount');
    expect(blockRefusal({ ...ATTEMPT, reason: '\u202e' })).toBe('invalidReason');
  });
});

describe('unblockRefusal', () => {
  it('lets the owner and the dispatcher while the distributor is writable', () => {
    expect(unblockRefusal('owner', true)).toBeNull();
    expect(unblockRefusal('dispatcher', true)).toBeNull();
  });

  it('refuses a driver, and anyone while read-only', () => {
    expect(unblockRefusal('driver', true)).toBe('notAllowed');
    expect(unblockRefusal('owner', false)).toBe('readOnly');
  });
});
