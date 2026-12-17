// Security review 2026-12-16 (PLAN §11): the owner's app takes a stored day only when one
// account stored both its operation and its sales.
import { describe, expect, it } from 'vitest';
import { summarizeOperation } from './operations';
import { summarizeSales } from './sales';
import { DAY } from './test-fixtures';
import { isTrustedPair } from './trust';

const operation = (by: string) => ({ ...summarizeOperation(DAY, []), computedBy: by });
const sales = (by: string) => ({ ...summarizeSales(DAY, 'PEN', []), computedBy: by });

describe('isTrustedPair', () => {
  it('takes a pair stored by one account', () => {
    expect(isTrustedPair(operation('owner-a'), sales('owner-a'))).toBe(true);
  });

  it('does not take an operation stored by another account than the sales', () => {
    expect(isTrustedPair(operation('dispatcher-a'), sales('owner-a'))).toBe(false);
  });

  it('does not take an operation without sales, nor sales without an operation', () => {
    expect(isTrustedPair(operation('owner-a'), undefined)).toBe(false);
    expect(isTrustedPair(undefined, sales('owner-a'))).toBe(false);
  });
});
