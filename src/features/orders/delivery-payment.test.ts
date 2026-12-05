import { describe, expect, it } from 'vitest';
import { cashShortcuts, isPaymentReady, readPayment } from './delivery-payment';

describe('cashShortcuts', () => {
  it('offers the exact total and the bills that cover it', () => {
    expect(cashShortcuts(4800)).toEqual([4800, 5000, 10_000, 20_000]);
  });

  it('skips the bills the total already passed and the ones that overpay too much', () => {
    expect(cashShortcuts(9600)).toEqual([9600, 10_000, 20_000]);
    expect(cashShortcuts(25_000)).toEqual([25_000]);
  });
});

describe('readPayment', () => {
  it('takes Yape and Plin as the frozen total, whatever was typed', () => {
    expect(readPayment('yape', 4800, '')).toEqual({
      ok: true,
      payment: { method: 'yape', amountCents: 4800 },
    });
    expect(readPayment('plin', 4800, 'x')).toMatchObject({ ok: true });
  });

  it('computes the change of a cash payment', () => {
    expect(readPayment('cash', 4800, '50')).toEqual({
      ok: true,
      payment: { method: 'cash', amountCents: 4800, paidWithCents: 5000, changeCents: 200 },
    });
    expect(readPayment('cash', 4800, 'S/ 48.00')).toMatchObject({ ok: true });
  });

  it.each(['', 'abc', '-5', '47.99', '300'])('refuses cash of "%s"', (typed) => {
    const read = readPayment('cash', 4800, typed);
    expect(read.ok).toBe(false);
    expect(read.ok === false && read.message.length).toBeGreaterThan(0);
  });
});

describe('isPaymentReady (Entregado needs a counted payment)', () => {
  it('is not ready without a way of paying', () => {
    expect(isPaymentReady(null, 4800, '')).toBe(false);
  });

  it('is ready with Yape or Plin', () => {
    expect(isPaymentReady('yape', 4800, '')).toBe(true);
    expect(isPaymentReady('plin', 4800, '')).toBe(true);
  });

  it('needs an amount that covers the total for cash', () => {
    expect(isPaymentReady('cash', 4800, '')).toBe(false);
    expect(isPaymentReady('cash', 4800, '40')).toBe(false);
    expect(isPaymentReady('cash', 4800, 'abc')).toBe(false);
    expect(isPaymentReady('cash', 4800, '48')).toBe(true);
    expect(isPaymentReady('cash', 4800, '50.00')).toBe(true);
  });
});
