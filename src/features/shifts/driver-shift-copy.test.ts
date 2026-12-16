import { describe, expect, it } from 'vitest';
import { shiftPageLead } from './driver-shift-copy';

describe('shiftPageLead (the line under "Tu jornada.")', () => {
  const ASKING = 'Pides la salida a Gas Demo; la central cuenta tu carga y la aprueba.';

  it('talks about asking for the exit only while there is none to run', () => {
    expect(shiftPageLead(null, 'Gas Demo')).toBe(ASKING);
    expect(shiftPageLead({ status: 'requested' }, 'Gas Demo')).toBe(ASKING);
    expect(shiftPageLead({ status: 'rejected' }, 'Gas Demo')).toBe(ASKING);
  });

  it('keeps the room of the line while the shift is unknown', () => {
    expect(shiftPageLead(undefined, 'Gas Demo')).toBe('\u00a0');
  });

  it.each(['approved', 'paused', 'closing', 'closed'] as const)(
    'says something true once the shift is %s',
    (status) => {
      const lead = shiftPageLead({ status }, 'Gas Demo');
      expect(lead).not.toContain('la central cuenta tu carga');
      expect(lead.length).toBeGreaterThan(0);
    },
  );
});
