const CENTS_PER_UNIT = 100;

const CURRENCY_SYMBOLS: Record<string, string> = { PEN: 'S/' };

/** The sign of a currency ("S/" for PEN), or its code when it has none of its own. */
export function currencySymbol(currency = 'PEN'): string {
  return CURRENCY_SYMBOLS[currency] ?? currency;
}

/** Formats integer cents for display, e.g. 3800 → "S/ 38.00". Money is never a float. */
export function formatMoney(amountCents: number, currency = 'PEN'): string {
  if (!Number.isInteger(amountCents)) {
    throw new TypeError(`Money must be integer cents, got ${amountCents}`);
  }
  const symbol = currencySymbol(currency);
  const sign = amountCents < 0 ? '-' : '';
  const absolute = Math.abs(amountCents);
  const units = Math.floor(absolute / CENTS_PER_UNIT).toLocaleString('en-US');
  const cents = String(absolute % CENTS_PER_UNIT).padStart(2, '0');
  return `${sign}${symbol} ${units}.${cents}`;
}
