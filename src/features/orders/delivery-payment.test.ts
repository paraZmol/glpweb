import { describe, expect, it } from 'vitest';
import {
  cashShortcuts,
  checkCash,
  isPaymentReady,
  paymentHint,
  readPayment,
} from './delivery-payment';

/** The distributor's Yape/Plin number; without one only cash closes a delivery. */
const PHONE = '900000019';
const NO_YAPE_PLIN = 'Esta distribuidora no puso un número de Yape o Plin. Cobra en efectivo.';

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
    expect(readPayment('yape', 4800, '', PHONE)).toEqual({
      ok: true,
      payment: { method: 'yape', amountCents: 4800 },
    });
    expect(readPayment('plin', 4800, 'x', PHONE)).toMatchObject({ ok: true });
  });

  it('computes the change of a cash payment', () => {
    expect(readPayment('cash', 4800, '50', PHONE)).toEqual({
      ok: true,
      payment: { method: 'cash', amountCents: 4800, paidWithCents: 5000, changeCents: 200 },
    });
    expect(readPayment('cash', 4800, 'S/ 48.00', PHONE)).toMatchObject({ ok: true });
  });

  // PLAN §11 (2026-12-16): the money must reach the distributor's own number.
  it('refuses Yape and Plin at a distributor with no Yape/Plin number, never cash', () => {
    expect(readPayment('yape', 4800, '', null)).toEqual({ ok: false, message: NO_YAPE_PLIN });
    expect(readPayment('plin', 4800, '', 'no es un número')).toMatchObject({ ok: false });
    expect(readPayment('cash', 4800, '50', null)).toMatchObject({ ok: true });
  });

  it.each(['', 'abc', '-5', '47.99', '300'])('refuses cash of "%s"', (typed) => {
    const read = readPayment('cash', 4800, typed, PHONE);
    expect(read.ok).toBe(false);
    expect(read.ok === false && read.message.length).toBeGreaterThan(0);
  });
});

describe('isPaymentReady (Entregado needs a counted payment)', () => {
  it('is not ready without a way of paying', () => {
    expect(isPaymentReady(null, 4800, '', PHONE)).toBe(false);
  });

  it('is ready with Yape or Plin', () => {
    expect(isPaymentReady('yape', 4800, '', PHONE)).toBe(true);
    expect(isPaymentReady('plin', 4800, '', PHONE)).toBe(true);
  });

  it("is not ready with Yape or Plin without the distributor's number", () => {
    expect(isPaymentReady('yape', 4800, '', null)).toBe(false);
    expect(isPaymentReady('cash', 4800, '48', null)).toBe(true);
  });

  it('needs an amount that covers the total for cash', () => {
    expect(isPaymentReady('cash', 4800, '', PHONE)).toBe(false);
    expect(isPaymentReady('cash', 4800, '40', PHONE)).toBe(false);
    expect(isPaymentReady('cash', 4800, 'abc', PHONE)).toBe(false);
    expect(isPaymentReady('cash', 4800, '48', PHONE)).toBe(true);
    expect(isPaymentReady('cash', 4800, '50.00', PHONE)).toBe(true);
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
    expect(paymentHint(null, 4800, '', PHONE)).toBe('Elige cómo pagó para entregar');
    expect(paymentHint('cash', 4800, '', PHONE)).toBe('Escribe con cuánto pagó para entregar');
    expect(paymentHint('cash', 4800, '40', PHONE)).toBe('Corrige con cuánto pagó para entregar');
    expect(paymentHint('cash', 4800, '9999', PHONE)).toBe('Corrige con cuánto pagó para entregar');
    expect(paymentHint('cash', 4800, 'abc', PHONE)).toBe('Corrige con cuánto pagó para entregar');
  });

  it("says to charge in cash for Yape without the distributor's number", () => {
    expect(paymentHint('yape', 4800, '', null)).toBe(NO_YAPE_PLIN);
  });

  it('is null once the payment can be recorded', () => {
    expect(paymentHint('cash', 4800, '50', PHONE)).toBeNull();
    expect(paymentHint('yape', 4800, '', PHONE)).toBeNull();
  });
});
