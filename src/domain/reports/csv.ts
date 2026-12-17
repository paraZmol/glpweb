// CSV files a spreadsheet opens (PLAN 8.2): comma separated, CRLF lines, UTF-8 with a byte order
// mark (so Excel reads the tildes), every value escaped. A text that starts like a formula gets an
// apostrophe in front (CSV injection, OWASP): a customer or an employee could have typed
// `=HYPERLINK(...)` into a note or a name, and the spreadsheet would run it.

export type CsvCell = string | number | null;

const BYTE_ORDER_MARK = '﻿';
const LINE_END = '\r\n';
const CENTS_PER_UNIT = 100;
/** What a spreadsheet reads as the start of a formula. */
const FORMULA_START = /^[=+\-@\t\r]/;
/** A plain number cannot be a formula: `-5.00` stays a number. */
const PLAIN_NUMBER = /^-?\d+(\.\d+)?$/;
/** What forces quotes: the separator, quotes, line breaks, and `;` for spreadsheets set to it. */
const NEEDS_QUOTES = /[",;\r\n]/;

/** One value, escaped and protected. */
export function csvCell(value: CsvCell): string {
  if (value === null) return '';
  let text = String(value);
  if (FORMULA_START.test(text) && !PLAIN_NUMBER.test(text)) text = `'${text}`;
  return NEEDS_QUOTES.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** The whole file: the header row, then one row per item. */
export function toCsv(header: readonly string[], rows: readonly (readonly CsvCell[])[]): string {
  const lines = [header, ...rows].map((row) => row.map(csvCell).join(','));
  return `${BYTE_ORDER_MARK}${lines.join(LINE_END)}${LINE_END}`;
}

/** Integer cents as money with two decimals and no symbol, for a spreadsheet: 3800 → `38.00`. */
export function csvMoney(cents: number): string {
  if (!Number.isSafeInteger(cents))
    throw new TypeError(`Money must be integer cents, got ${cents}`);
  const sign = cents < 0 ? '-' : '';
  const absolute = Math.abs(cents);
  const units = Math.floor(absolute / CENTS_PER_UNIT);
  return `${sign}${units}.${String(absolute % CENTS_PER_UNIT).padStart(2, '0')}`;
}
