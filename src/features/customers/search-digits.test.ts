import { describe, expect, it } from 'vitest';
import { searchDigitsOf } from './search-digits';

describe('searchDigitsOf', () => {
  it('keeps the digits a person types', () => {
    expect(searchDigitsOf('90000')).toBe('90000');
  });

  it('turns a pasted number with country code and spaces into the nine digits', () => {
    expect(searchDigitsOf('+51 900 000 081')).toBe('900000081');
    expect(searchDigitsOf('51900000081')).toBe('900000081');
  });

  it('drops dashes and letters and never gives more than nine digits', () => {
    expect(searchDigitsOf('900-000-081')).toBe('900000081');
    expect(searchDigitsOf('9000000810')).toBe('900000081');
    expect(searchDigitsOf('abc')).toBe('');
  });

  it('keeps a short number that starts with 51 as it is', () => {
    expect(searchDigitsOf('51')).toBe('51');
  });
});
