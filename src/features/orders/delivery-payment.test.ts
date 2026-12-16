import { describe, expect, it } from 'vitest';
import {
  cashShortcuts,
  checkCash,
  isPaymentReady,
  paymentHint,
  readPayment,
} from './delivery-payment';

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

describe('checkCash (what the driver reads under the amount)', () => {
  it('works out the change of an amount that covers the total', () => {
    expect(checkCash(4800, '50', 'PEN')).toEqual({ status: 'ok', changeCents: 200 });
    expect(checkCash(4800, '248', 'PEN')).toEqual({ status: 'ok', changeCents: 20_000 });
  });

  it('says how much is missing when it falls short', () => {
    expect(checkCash(4800, '40', 'PEN')).toEqual({
      status: 'short',
      message: 'Con S/ 40.00 no alcanza: faltan S/ 8.00.',
    });
  });

  it('refuses a change beyond the S/ 200 the domain accepts, never showing it', () => {
    const check = checkCash(4800, '9999', 'PEN');
    expect(check).toEqual({
      status: 'tooMuch',
      message: 'Revisa el monto: con S/ 9,999.00 el vuelto pasa de S/ 200.00.',
    });
  });

  it('tells empty and non-amount text apart', () => {
    expect(checkCash(4800, '  ', 'PEN')).toEqual({ status: 'empty' });
    expect(checkCash(4800, 'abc', 'PEN')).toMatchObject({ status: 'notAmount' });
  });
});

describe('paymentHint (the reason under a disabled "Entregado")', () => {
  it('names the real cause', () => {
    expect(paymentHint(null, 4800, '')).toBe('Elige cómo pagó para entregar');
    expect(paymentHint('cash', 4800, '')).toBe('Escribe con cuánto pagó para entregar');
    expect(paymentHint('cash', 4800, '40')).toBe('Corrige con cuánto pagó para entregar');
    expect(paymentHint('cash', 4800, '9999')).toBe('Corrige con cuánto pagó para entregar');
    expect(paymentHint('cash', 4800, 'abc')).toBe('Corrige con cuánto pagó para entregar');
  });

  it('is null once the payment can be recorded', () => {
    expect(paymentHint('cash', 4800, '50')).toBeNull();
    expect(paymentHint('yape', 4800, '')).toBeNull();
  });
});
