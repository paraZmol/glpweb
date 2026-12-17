import { describe, expect, it } from 'vitest';
import {
  minutesLabel,
  percentLabel,
  presetRange,
  rangeLabel,
  scoreLabel,
  shareOf,
} from './report-copy';

// PLAN 8.1; ui-system §4: how the report says its range and figures.
describe('report copy', () => {
  const NOW = new Date('2026-12-16T15:00:00Z');

  it.each([
    ['today', { from: '2026-12-16', to: '2026-12-16' }],
    ['week', { from: '2026-12-10', to: '2026-12-16' }],
    ['month', { from: '2026-11-17', to: '2026-12-16' }],
  ] as const)('gives the %s preset its days, today included', (id, range) => {
    expect(presetRange(id, NOW)).toEqual(range);
  });

  it.each([
    [{ from: '2026-12-16', to: '2026-12-16' }, /^16 dic\.? 2026$/],
    [{ from: '2026-12-10', to: '2026-12-16' }, /^del 10 dic\.? al 16 dic\.? 2026$/],
    [{ from: '2025-12-20', to: '2026-01-05' }, /^del 20 dic\.? 2025 al 5 ene\.? 2026$/],
  ])('writes the range %j', (range, label) => {
    expect(rangeLabel(range)).toMatch(label);
  });

  it('writes minutes, percents and scores as the interface does, with a dash for nothing', () => {
    expect(minutesLabel(24)).toBe('24 min');
    expect(minutesLabel(null)).toBe('—');
    expect(percentLabel(83)).toBe('83 %');
    expect(percentLabel(null)).toBe('—');
    expect(scoreLabel(4.3)).toBe('4,3');
    expect(scoreLabel(5)).toBe('5,0');
  });

  it('never divides by zero for the length of a bar', () => {
    expect(shareOf(3, 0)).toBe(0);
    expect(shareOf(1, 4)).toBe(0.25);
  });
});
