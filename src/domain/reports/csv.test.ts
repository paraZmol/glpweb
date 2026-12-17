// PLAN 8.2: CSV escaping, CSV injection (OWASP) and money with two decimals.
import { describe, expect, it } from 'vitest';
import { csvCell, csvMoney, toCsv } from './csv';

describe('csvCell', () => {
  it.each([
    ['plain', 'plain'],
    ['Balón 10 kg · Ñandú', 'Balón 10 kg · Ñandú'],
    ['uno, dos', '"uno, dos"'],
    ['dice "hola"', '"dice ""hola"""'],
    ['línea\notra', '"línea\notra"'],
    ['retorno\r\nfin', '"retorno\r\nfin"'],
    ['a;b', '"a;b"'],
    ['', ''],
  ])('writes %j as %j', (value, written) => {
    expect(csvCell(value)).toBe(written);
  });

  it.each([
    ['=1+1', "'=1+1"],
    ['+51 900', "'+51 900"],
    ['-2+3', "'-2+3"],
    ['@SUM(A1)', "'@SUM(A1)"],
    ['\tTAB', "'\tTAB"],
    ['\r=1', '"\'\r=1"'],
    ['=HYPERLINK("http://x","clic")', '"\'=HYPERLINK(""http://x"",""clic"")"'],
    ['=1,2', '"\'=1,2"'],
  ])('neutralizes the formula %j', (value, written) => {
    expect(csvCell(value)).toBe(written);
  });

  it.each([
    ['-5.00', '-5.00'],
    ['-12', '-12'],
    [-3, '-3'],
    [0, '0'],
  ])('keeps the plain number %j a number', (value, written) => {
    expect(csvCell(value)).toBe(written);
  });

  it('writes null as an empty cell', () => {
    expect(csvCell(null)).toBe('');
  });
});

describe('toCsv', () => {
  it('starts with a byte order mark and ends every row with CRLF', () => {
    expect(toCsv(['A', 'B'], [['1', null]])).toBe('﻿A,B\r\n1,\r\n');
  });

  it('writes only the header without rows', () => {
    expect(toCsv(['Pedido'], [])).toBe('﻿Pedido\r\n');
  });
});

describe('csvMoney', () => {
  it.each([
    [3800, '38.00'],
    [5, '0.05'],
    [0, '0.00'],
    [-500, '-5.00'],
    [123_456_789, '1234567.89'],
  ])('writes %i cents as %s', (cents, written) => {
    expect(csvMoney(cents)).toBe(written);
  });

  it('refuses a float', () => {
    expect(() => csvMoney(10.5)).toThrow(TypeError);
  });
});
