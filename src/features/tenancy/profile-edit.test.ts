import { describe, expect, it } from 'vitest';
import { publicDistributorOf } from '../../../tests/support/account-fixtures';
import type { DistributorProfilePatch } from '../../domain/tenancy/distributor-input';
import { InvalidInputError, PermissionDeniedError } from '../../domain/tenancy/errors';
import { touchesIdentity } from '../../domain/tenancy/listing';
import {
  hasChanges,
  identityNoticeFieldOf,
  profileEditErrorsOf,
  profileEditFormOf,
  profilePatchOf,
  toggleDay,
  validateProfileEdit,
} from './profile-edit';

const STORED = publicDistributorOf();
const FORM = profileEditFormOf(STORED);

// PLAN 2.11: the owner edits the public profile; only what changed travels.
describe('profilePatchOf', () => {
  it('is empty for a form nobody touched', () => {
    const patch = profilePatchOf(FORM, STORED);

    expect(patch).toEqual({});
    expect(hasChanges(patch)).toBe(false);
  });

  it.each([
    ['a phone typed with spaces', { contactPhone: '900 000 011' }],
    ['a name with spaces around', { name: '  Gas Demo Norte ' }],
    ['the colour in capitals', { brandColor: '#E11D48' }],
    ['the days in another order', { days: [6, 5, 4, 3, 2, 1] }],
    ['the address with spaces around', { addressLine: ' Av. Demo 123 ' }],
    ['an empty complaints book link', { complaintsBookUrl: '   ' }],
  ])('does not count %s as a change', (_case, change) => {
    expect(profilePatchOf({ ...FORM, ...change }, STORED)).toEqual({});
  });

  it.each([
    ['name', { name: 'Gas Demo Centro' }, true],
    ['contactPhone', { contactPhone: '900000012' }, true],
    ['whatsapp', { whatsapp: '900000013' }, true],
    ['addressLine', { addressLine: 'Jr. Demo 456' }, true],
    ['coverageRadiusKm', { coverageRadiusKm: 8 }, false],
    ['brandColor', { brandColor: '#1f2937' }, false],
    // PLAN §11 (2026-10-15): the complaints book never sends the listing back to review.
    ['complaintsBookUrl', { complaintsBookUrl: 'https://example.com/libro' }, false],
  ] as const)('carries only %s when only it changed', (field, change, isIdentity) => {
    const patch = profilePatchOf({ ...FORM, ...change }, STORED);

    expect(Object.keys(patch)).toEqual([field]);
    expect(touchesIdentity(patch)).toBe(isIdentity);
  });

  it.each([
    ['a day less', { days: [1, 2, 3, 4, 5] }],
    ['another opening time', { opensAt: '06:30' }],
    ['another closing time', { closesAt: '21:00' }],
  ])('carries the whole schedule for %s, which does not send it back to review', (_c, change) => {
    const form = { ...FORM, ...change };
    const patch = profilePatchOf(form, STORED);

    expect(patch).toEqual({
      schedule: { days: form.days, opensAt: form.opensAt, closesAt: form.closesAt },
    });
    expect(touchesIdentity(patch)).toBe(false);
  });

  it('never carries an identity field that did not change, whatever else did', () => {
    const patch = profilePatchOf({ ...FORM, coverageRadiusKm: 9, brandColor: '#1f2937' }, STORED);

    expect(touchesIdentity(patch)).toBe(false);
  });
});

describe('toggleDay', () => {
  it('adds a day in the order of the week and removes one that was there', () => {
    expect(toggleDay([1, 3], 2)).toEqual([1, 2, 3]);
    expect(toggleDay([1, 2, 3], 2)).toEqual([1, 3]);
    expect(toggleDay([], 0)).toEqual([0]);
  });
});

describe('validateProfileEdit', () => {
  it('accepts a valid change', () => {
    expect(validateProfileEdit({ contactPhone: '900 000 012', coverageRadiusKm: 8 })).toEqual({});
  });

  it.each([
    [{ name: ' ' }, 'name', 'Escribe el nombre de tu distribuidora, con al menos 2 letras.'],
    [
      { contactPhone: '12345' },
      'contactPhone',
      'Escribe un celular de 9 dígitos que empiece en 9.',
    ],
    [{ whatsapp: '' }, 'whatsapp', 'Completa este dato.'],
    [
      { schedule: { days: [], opensAt: '07:00', closesAt: '20:00' } },
      'schedule',
      'Elige al menos un día y escribe la hora de apertura y la de cierre.',
    ],
    [
      { schedule: { days: [1], opensAt: '', closesAt: '20:00' } },
      'schedule',
      'Elige al menos un día y escribe la hora de apertura y la de cierre.',
    ],
    [{ brandColor: 'rojo' }, 'brandColor', 'Elige un color válido.'],
  ] satisfies [DistributorProfilePatch, string, string][])(
    'explains %j next to its field',
    (patch, field, message) => {
      expect(validateProfileEdit(patch)).toEqual({ [field]: message });
    },
  );

  it('refuses a colour the background swallows', () => {
    expect(validateProfileEdit({ brandColor: '#ffffff' }).brandColor).toMatch(
      /casi no se distingue/,
    );
  });
});

describe('profileEditErrorsOf', () => {
  it('paints the fields the repository rejected', () => {
    const error = new InvalidInputError([{ field: 'whatsapp', code: 'invalid' }]);

    expect(Object.keys(profileEditErrorsOf(error))).toEqual(['whatsapp']);
  });

  it('explains a refusal of the rules for the whole form', () => {
    expect(profileEditErrorsOf(new PermissionDeniedError()).form).toBe(
      'No tienes permiso para hacer esto, o la distribuidora está en solo lectura.',
    );
  });
});

// ux-reviewer 2026-10-12: the cost of an edit is said under the field being edited, not under
// a group the address is not in.
describe('identityNoticeFieldOf', () => {
  it('says nothing while the name, the phones and the address are as stored', () => {
    expect(identityNoticeFieldOf({}, null)).toBeNull();
    expect(
      identityNoticeFieldOf({ coverageRadiusKm: 8, brandColor: '#1757d6' }, 'name'),
    ).toBeNull();
  });

  it.each(['name', 'contactPhone', 'whatsapp', 'addressLine'] as const)(
    'points at %s when it is the one edited last',
    (field) => {
      const patch = { name: 'Gas Demo Centro', [field]: 'otro valor' };

      expect(identityNoticeFieldOf(patch, field)).toBe(field);
    },
  );

  it('falls back to the first changed field when the last edited one was put back', () => {
    expect(identityNoticeFieldOf({ addressLine: 'Av. Demo 456' }, 'name')).toBe('addressLine');
    expect(
      identityNoticeFieldOf({ whatsapp: '900000013', addressLine: 'Av. Demo 456' }, null),
    ).toBe('whatsapp');
  });
});

// PLAN §11 (2026-10-15): the link to the virtual complaints book.
describe('the complaints book in the edit of the profile', () => {
  const WITH_BOOK = publicDistributorOf({ complaintsBookUrl: 'https://example.com/libro' });

  it('starts from the stored link', () => {
    expect(profileEditFormOf(WITH_BOOK).complaintsBookUrl).toBe('https://example.com/libro');
  });

  it('does not count the same link with the host in capitals as a change', () => {
    const form = {
      ...profileEditFormOf(WITH_BOOK),
      complaintsBookUrl: 'HTTPS://Example.com/libro',
    };
    expect(profilePatchOf(form, WITH_BOOK)).toEqual({});
  });

  it('carries an emptied field, which removes the link', () => {
    const form = { ...profileEditFormOf(WITH_BOOK), complaintsBookUrl: '' };
    const patch = profilePatchOf(form, WITH_BOOK);

    expect(patch).toEqual({ complaintsBookUrl: '' });
    expect(validateProfileEdit(patch)).toEqual({});
  });

  it('explains a link that is not https', () => {
    expect(validateProfileEdit({ complaintsBookUrl: 'http://example.com/libro' })).toEqual({
      complaintsBookUrl:
        'Pega el enlace completo de tu Libro de Reclamaciones virtual: empieza con https://',
    });
  });
});

// PLAN 5.4 (user 2026-12-15): the number customers pay to with Yape or Plin.
describe('the Yape or Plin number in the edit of the profile', () => {
  const WITH_NUMBER = publicDistributorOf({ yapePlinPhone: '900000023' });

  it('starts from the stored number, or empty', () => {
    expect(profileEditFormOf(WITH_NUMBER).yapePlinPhone).toBe('900000023');
    expect(FORM.yapePlinPhone).toBe('');
  });

  it('does not count the same number typed with spaces as a change', () => {
    const form = { ...profileEditFormOf(WITH_NUMBER), yapePlinPhone: '900 000 023' };
    expect(profilePatchOf(form, WITH_NUMBER)).toEqual({});
  });

  it('carries a new number, which sends the listing back to review like a phone', () => {
    const patch = profilePatchOf({ ...FORM, yapePlinPhone: '900000024' }, STORED);

    expect(patch).toEqual({ yapePlinPhone: '900000024' });
    expect(touchesIdentity(patch)).toBe(true);
    expect(identityNoticeFieldOf(patch, null)).toBe('yapePlinPhone');
  });

  it('carries an emptied field, which removes the number', () => {
    const form = { ...profileEditFormOf(WITH_NUMBER), yapePlinPhone: '' };
    const patch = profilePatchOf(form, WITH_NUMBER);

    expect(patch).toEqual({ yapePlinPhone: '' });
    expect(validateProfileEdit(patch)).toEqual({});
  });

  it('explains a number that is not a Peruvian mobile', () => {
    expect(validateProfileEdit({ yapePlinPhone: '12345' })).toEqual({
      yapePlinPhone: 'Escribe el celular de Yape o Plin: 9 dígitos que empiecen en 9.',
    });
  });
});
