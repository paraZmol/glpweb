import { describe, expect, it } from 'vitest';
import { ageLabel } from './order-age';

const at = (minutesAgo: number) => {
  const now = new Date('2026-12-05T15:30:00Z');
  return { created: new Date(now.getTime() - minutesAgo * 60_000), now };
};

describe('ageLabel', () => {
  it.each([
    [0, 'hace menos de 1 min'],
    [4, 'hace 4 min'],
    [59, 'hace 59 min'],
    [60, 'hace 1 h'],
    [80, 'hace 1 h 20 min'],
    [1500, 'hace más de un día'],
  ])('says %i minutes as "%s"', (minutes, text) => {
    const { created, now } = at(minutes);
    expect(ageLabel(created, now)).toBe(text);
  });

  it('never goes negative when the clock of the phone is behind', () => {
    const { created, now } = at(-3);
    expect(ageLabel(created, now)).toBe('hace menos de 1 min');
  });
});
