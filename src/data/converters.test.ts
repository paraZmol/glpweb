import { Timestamp } from 'firebase/firestore';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_BRAND_COLOR,
  DEFAULT_COVERAGE_RADIUS_KM,
  DEFAULT_MAX_CYLINDERS_PER_ORDER,
  DEFAULT_SCHEDULE,
} from '../domain/tenancy/constants';
import { CorruptDocumentError } from '../domain/tenancy/errors';
import {
  parseAcceptanceEntry,
  parseAddress,
  parseControl,
  parseHelper,
  parseInvite,
  parsePublicDistributor,
  parseMember,
  parseOrder,
  parsePrivateSettings,
  parseProduct,
  parseReviewNote,
  parseUserProfile,
} from './converters';

const AT = new Date('2026-03-10T15:00:00Z');
const stamp = Timestamp.fromDate(AT);

const MINIMAL_DISTRIBUTOR = {
  name: 'Gas Demo A',
  slug: 'gas-demo-a',
  contactPhone: '900000001',
  plant: { lat: -12.0464, lng: -77.0428 },
  acceptingOrders: true,
  createdAt: stamp,
};

describe('parsePublicDistributor', () => {
  it('reads a full document', () => {
    const distributor = parsePublicDistributor('dist-a', 'distributors/dist-a', {
      ...MINIMAL_DISTRIBUTOR,
      whatsapp: '900000002',
      addressLine: 'Av. Principal 100',
      coverageRadiusKm: 8,
      brandColor: '#0a7cff',
      schedule: { days: [1, 2], opensAt: '08:00', closesAt: '18:00' },
      maxCylindersPerOrder: 5,
      brands: ['Marca Uno'],
      priceFromCents: 3800,
      priceFromWeightKg: 10,
      complaintsBookUrl: 'https://example.com/libro',
      currency: 'PEN',
      updatedAt: stamp,
    });

    expect(distributor).toMatchObject({
      id: 'dist-a',
      whatsapp: '900000002',
      coverageRadiusKm: 8,
      schedule: { days: [1, 2], opensAt: '08:00', closesAt: '18:00' },
      brands: ['Marca Uno'],
      priceFromCents: 3800,
      priceFromWeightKg: 10,
      complaintsBookUrl: 'https://example.com/libro',
      acceptingOrders: true,
    });
  });

  it('fills defaults for fields that were added after the document was written', () => {
    const distributor = parsePublicDistributor(
      'dist-a',
      'distributors/dist-a',
      MINIMAL_DISTRIBUTOR,
    );

    expect(distributor).toMatchObject({
      whatsapp: '900000001',
      addressLine: '',
      coverageRadiusKm: DEFAULT_COVERAGE_RADIUS_KM,
      brandColor: DEFAULT_BRAND_COLOR,
      schedule: DEFAULT_SCHEDULE,
      maxCylindersPerOrder: DEFAULT_MAX_CYLINDERS_PER_ORDER,
      brands: [],
      priceFromCents: null,
      priceFromWeightKg: null,
      complaintsBookUrl: null,
      currency: 'PEN',
      updatedAt: AT,
    });
  });

  // PLAN §11 (2026-10-15): a link is only ever built from an address that passes the check.
  it.each(['javascript:alert(1)', 'http://example.com/libro', 'https://example.com/a b'])(
    'drops a stored complaints book link that is not a safe https address (%s)',
    (complaintsBookUrl) => {
      const data = { ...MINIMAL_DISTRIBUTOR, complaintsBookUrl };
      expect(
        parsePublicDistributor('dist-a', 'distributors/dist-a', data).complaintsBookUrl,
      ).toBeNull();
    },
  );

  it.each([
    ['a missing name', { name: undefined }],
    ['a numeric slug', { slug: 5 }],
    ['a plant off the globe', { plant: { lat: 120, lng: 0 } }],
    ['a plant as text', { plant: '-12,-77' }],
    ['no createdAt', { createdAt: null }],
  ])('rejects %s instead of guessing', (_case, change) => {
    const data = { ...MINIMAL_DISTRIBUTOR, ...change };
    expect(() => parsePublicDistributor('dist-a', 'distributors/dist-a', data)).toThrow(
      CorruptDocumentError,
    );
  });

  // PLAN 2.9: the public profile carries no plan, trial date or account id.
  it('never returns the control fields, even from a document that still has them', () => {
    const legacy = { ...MINIMAL_DISTRIBUTOR, ownerUid: 'owner-a', status: 'pastDue' };
    const distributor = parsePublicDistributor('dist-a', 'distributors/dist-a', {
      ...legacy,
      trialEndsAt: stamp,
    });

    expect(Object.keys(distributor)).not.toEqual(
      expect.arrayContaining(['ownerUid', 'status', 'trialEndsAt']),
    );
    expect(distributor).not.toHaveProperty('ownerUid');
    expect(distributor).not.toHaveProperty('status');
    expect(distributor).not.toHaveProperty('trialEndsAt');
  });

  it('does not list a document written before the acceptingOrders flag existed', () => {
    const { acceptingOrders: _dropped, ...older } = MINIMAL_DISTRIBUTOR;

    expect(parsePublicDistributor('dist-a', 'distributors/dist-a', older).acceptingOrders).toBe(
      false,
    );
  });

  it('drops list items and prices of the wrong type', () => {
    const data = { ...MINIMAL_DISTRIBUTOR, brands: ['Marca Uno', 7, null], priceFromCents: 38.5 };
    const distributor = parsePublicDistributor('dist-a', 'distributors/dist-a', data);

    expect(distributor.brands).toEqual(['Marca Uno']);
    expect(distributor.priceFromCents).toBeNull();
  });
});

describe('parseControl', () => {
  const CONTROL = { ownerUid: 'owner-a', status: 'trial', trialEndsAt: stamp, createdAt: stamp };
  const path = 'distributors/dist-a/private/control';

  it('reads the plan state of a distributor, not approved when the document predates it', () => {
    expect(parseControl('control', path, CONTROL)).toEqual({
      ownerUid: 'owner-a',
      status: 'trial',
      trialEndsAt: AT,
      listingApproved: false,
      approvedAt: null,
      approvedBy: null,
      reviewNoteAt: null,
      reviewNote: null,
      correctedAt: null,
      distributorName: null,
      slug: null,
      createdAt: AT,
      updatedAt: AT,
    });
  });

  // PLAN 2.11
  it('reads the copies of the public name and link, and the correction mark', () => {
    const full = {
      ...CONTROL,
      reviewNote: 'Falta el registro.',
      correctedAt: stamp,
      distributorName: 'Gas Demo',
      slug: 'gas-demo',
    };

    expect(parseControl('control', path, full)).toMatchObject({
      correctedAt: AT,
      distributorName: 'Gas Demo',
      slug: 'gas-demo',
    });
  });

  it('reads a correction mark that is not a timestamp as none', () => {
    const forged = { ...CONTROL, reviewNote: 'x', correctedAt: '2026-10-11' };

    expect(parseControl('control', path, forged).correctedAt).toBeNull();
  });

  // PLAN 2.11
  it('reads an approval with its signature', () => {
    const approved = { ...CONTROL, listingApproved: true, approvedAt: stamp, approvedBy: 'admin' };

    expect(parseControl('control', path, approved)).toMatchObject({
      listingApproved: true,
      approvedAt: AT,
      approvedBy: 'admin',
      reviewNote: null,
    });
  });

  // PLAN 3.2: the control document keeps the mark; the text lives in private/review.
  it('reads the mark of a note of a listing that was sent back', () => {
    const sentBack = { ...CONTROL, listingApproved: false, reviewNoteAt: stamp };

    expect(parseControl('control', path, sentBack)).toMatchObject({
      listingApproved: false,
      reviewNoteAt: AT,
      reviewNote: null,
    });
  });

  it('still reads the text a control document older than PLAN 3.2 kept', () => {
    const older = { ...CONTROL, listingApproved: false, reviewNote: 'Falta el registro.' };

    expect(parseControl('control', path, older)).toMatchObject({
      reviewNoteAt: null,
      reviewNote: 'Falta el registro.',
    });
  });

  it.each([
    ['text', 'true'],
    ['a number', 1],
    ['null', null],
  ])('never reads an approval written as %s as approved', (_case, listingApproved) => {
    expect(parseControl('control', path, { ...CONTROL, listingApproved }).listingApproved).toBe(
      false,
    );
  });

  it.each([
    ['an unknown status', { status: 'vip' }],
    ['trialEndsAt as text', { trialEndsAt: '2026-01-01' }],
    ['no founder', { ownerUid: undefined }],
  ])('rejects %s instead of guessing', (_case, change) => {
    expect(() => parseControl('control', path, { ...CONTROL, ...change })).toThrow(
      CorruptDocumentError,
    );
  });
});

describe('parseMember', () => {
  const MEMBER = { distributorId: 'dist-a', role: 'driver', active: true, createdAt: stamp };

  it('reads a member and takes the uid from the document id', () => {
    const member = parseMember('driver-a', 'distributors/dist-a/members/driver-a', MEMBER);
    expect(member).toMatchObject({
      uid: 'driver-a',
      role: 'driver',
      active: true,
      displayName: '',
      distributorName: '',
    });
  });

  it('reads the copy of the distributor name', () => {
    const named = { ...MEMBER, distributorName: 'Gas Demo A' };

    expect(parseMember('driver-a', 'p', named).distributorName).toBe('Gas Demo A');
  });

  it('treats a member without the active flag as inactive', () => {
    const { active: _dropped, ...withoutFlag } = MEMBER;
    expect(parseMember('driver-a', 'p', withoutFlag).active).toBe(false);
  });

  it('rejects an unknown role', () => {
    expect(() => parseMember('x', 'p', { ...MEMBER, role: 'admin' })).toThrow(CorruptDocumentError);
  });
});

describe('parseUserProfile', () => {
  it('reads a profile and normalises an empty phone to null', () => {
    const profile = parseUserProfile('u1', 'users/u1', {
      displayName: 'C. Cliente',
      phone: '',
      createdAt: stamp,
      updatedAt: stamp,
    });

    expect(profile).toEqual({
      uid: 'u1',
      displayName: 'C. Cliente',
      phone: null,
      ownedDistributorIds: [],
      terms: null,
      privacy: null,
      createdAt: AT,
      updatedAt: AT,
    });
  });

  it('rejects a profile without a name', () => {
    expect(() => parseUserProfile('u1', 'users/u1', { createdAt: stamp })).toThrow(
      CorruptDocumentError,
    );
  });
});

describe('parseAddress', () => {
  const ADDRESS = {
    label: 'Casa',
    addressLine: 'Calle Uno 123',
    location: { lat: -12.0464, lng: -77.0428 },
    createdAt: stamp,
  };

  it('reads an address and defaults the reference', () => {
    expect(parseAddress('a0', 'users/u1/addresses/a0', ADDRESS)).toMatchObject({
      id: 'a0',
      reference: '',
      location: ADDRESS.location,
    });
  });

  it('rejects an address without a valid point', () => {
    const broken = { ...ADDRESS, location: { lat: 0 } };
    expect(() => parseAddress('a0', 'p', broken)).toThrow(CorruptDocumentError);
  });
});

describe('parsePrivateSettings — verification data (PLAN 2.11)', () => {
  const SETTINGS = { ownerUid: 'owner-a', createdAt: stamp };

  it('reads the RUC, the legal name and the record number', () => {
    const settings = parsePrivateSettings('settings', 'p', {
      ...SETTINGS,
      taxId: '20000000001',
      legalName: 'Gas Demo A S.A.C.',
      hydrocarbonsRegistry: '00000-074-000000',
    });

    expect(settings).toMatchObject({
      taxId: '20000000001',
      legalName: 'Gas Demo A S.A.C.',
      hydrocarbonsRegistry: '00000-074-000000',
    });
  });

  it('reads them as empty in a document older than the fields', () => {
    expect(parsePrivateSettings('settings', 'p', SETTINGS)).toMatchObject({
      taxId: '',
      legalName: '',
      hydrocarbonsRegistry: '',
    });
  });
});

describe('parsePrivateSettings', () => {
  it('reads the settings and falls back to the trial plan for an unknown one', () => {
    const settings = parsePrivateSettings('settings', 'p', {
      ownerUid: 'owner-a',
      ownerName: 'A. Dueña',
      ownerPhone: '900000002',
      ownerEmail: 'owner-a@example.com',
      plan: 'something-new',
      createdAt: stamp,
    });

    expect(settings).toMatchObject({
      ownerUid: 'owner-a',
      plan: 'trial',
      terms: null,
      authorityDeclaredAt: null,
    });
  });

  it('reads the acceptance of the terms and the authority declaration', () => {
    const settings = parsePrivateSettings('settings', 'p', {
      ownerUid: 'owner-a',
      terms: { version: '0.1', acceptedAt: stamp },
      authorityDeclaredAt: stamp,
      createdAt: stamp,
    });

    expect(settings.terms).toEqual({ version: '0.1', acceptedAt: AT });
    expect(settings.authorityDeclaredAt).toEqual(AT);
  });

  it('ignores a malformed acceptance instead of trusting it', () => {
    const settings = parsePrivateSettings('settings', 'p', {
      ownerUid: 'owner-a',
      terms: { version: 1, acceptedAt: 'ayer' },
      createdAt: stamp,
    });

    expect(settings.terms).toBeNull();
  });
});

// PLAN 2.11: the history of acceptances is proof, so a line that cannot be read is an error.
describe('parseAcceptanceEntry', () => {
  const ENTRY = { document: 'terms', version: '0.2', acceptedAt: stamp };
  const PATH = 'users/u1/acceptances/terms-0.2';

  it('reads an entry of the history', () => {
    expect(parseAcceptanceEntry('terms-0.2', PATH, ENTRY)).toEqual({
      id: 'terms-0.2',
      document: 'terms',
      version: '0.2',
      acceptedAt: AT,
    });
  });

  it.each([
    ['a text nobody accepts', { ...ENTRY, document: 'cookies' }],
    ['no version', { document: 'terms', acceptedAt: stamp }],
    ['a date that is not a timestamp', { ...ENTRY, acceptedAt: '2026-03-10' }],
  ])('rejects an entry with %s', (_case, broken) => {
    expect(() => parseAcceptanceEntry('terms-0.2', PATH, broken)).toThrow(CorruptDocumentError);
  });
});

// PLAN 3.1: a product of the catalogue.
describe('parseProduct', () => {
  const PATH = 'distributors/dist-a/products/p00';
  const STORED = {
    brand: 'Marca Uno',
    brandColor: '#1757d6',
    weightKg: 10,
    name: 'Balón 10 kg',
    refillPriceCents: 5200,
    fullPriceCents: 18500,
    currency: 'PEN',
    active: true,
    sortOrder: 3,
    createdAt: stamp,
    updatedAt: stamp,
  };

  it('reads a full document', () => {
    expect(parseProduct('p00', PATH, STORED)).toEqual({
      id: 'p00',
      brand: 'Marca Uno',
      brandColor: '#1757d6',
      weightKg: 10,
      name: 'Balón 10 kg',
      refillPriceCents: 5200,
      fullPriceCents: 18500,
      currency: 'PEN',
      active: true,
      sortOrder: 3,
      promotedUntil: null,
      createdAt: AT,
      updatedAt: AT,
    });
  });

  it('reads the price lock of PLAN 3.5', () => {
    expect(parseProduct('p00', PATH, { ...STORED, promotedUntil: stamp }).promotedUntil).toEqual(
      AT,
    );
  });

  it('gives defaults to what a document may lack', () => {
    const product = parseProduct('p00', PATH, {
      brand: 'Marca Uno',
      weightKg: 45,
      refillPriceCents: 19000,
      createdAt: stamp,
    });
    expect(product).toMatchObject({
      brandColor: null,
      name: 'Balón 45 kg',
      fullPriceCents: null,
      currency: 'PEN',
      active: false,
      sortOrder: 0,
      updatedAt: AT,
    });
  });

  it.each([
    ['not whole cents', 18500.5],
    ['not above the refill', 5200],
    ['text', '18500'],
  ])('reads a full price that is %s as "not sold with its container"', (_case, value) => {
    expect(
      parseProduct('p00', PATH, { ...STORED, fullPriceCents: value }).fullPriceCents,
    ).toBeNull();
  });

  it.each([
    ['a refill price that is not whole cents', { refillPriceCents: 52.5 }],
    ['no refill price', { refillPriceCents: undefined }],
    ['no brand', { brand: undefined }],
    ['no weight', { weightKg: undefined }],
  ])('refuses a document with %s', (_case, change) => {
    expect(() => parseProduct('p00', PATH, { ...STORED, ...change })).toThrow(CorruptDocumentError);
  });
});

// PLAN §11, 2026-11-28: a cancelled order keeps the reason alone.
describe('parseOrder', () => {
  const cancelledWith = (cancellation: unknown) =>
    parseOrder('order-1', 'distributors/dist-a/orders/order-1', {
      status: 'cancelled',
      origin: 'phone',
      customerUid: null,
      zone: { lat: -12.055, lng: -77.045 },
      lines: [
        {
          productId: 'p00',
          saleMode: 'refill',
          quantity: 1,
          brand: 'Marca Uno',
          name: 'Balón 10 kg',
          weightKg: 10,
          listPriceCents: 5200,
          unitPriceCents: 5200,
          discountCents: 0,
          promotionId: null,
        },
      ],
      totalCents: 5200,
      promisedMinutes: 8,
      createdBy: 'owner-1',
      createdAt: stamp,
      cancelledAt: stamp,
      cancellation,
    }).cancellation;

  it('reads the reason of a cancellation and nothing else', () => {
    expect(cancelledWith({ reason: 'other' })).toEqual({ reason: 'other' });
    expect(cancelledWith({ reason: 'other', note: 'Hola' })).toEqual({ reason: 'other' });
  });

  it.each([
    ['none', null],
    ['an unknown reason', { reason: 'bored' }],
  ])('reads no cancellation when there is %s', (_case, cancellation) => {
    expect(cancelledWith(cancellation)).toBeNull();
  });
});

// PLAN 4.2 (user 2026-12-13): the title of the promotion frozen in the line, optional when read.
describe('parseOrder — the frozen title of a promotion', () => {
  const lineRead = (line: Record<string, unknown>) =>
    parseOrder('order-2', 'distributors/dist-a/orders/order-2', {
      status: 'pending',
      origin: 'app',
      customerUid: 'u1',
      zone: { lat: -12.055, lng: -77.045 },
      lines: [
        {
          productId: 'p00',
          saleMode: 'refill',
          quantity: 1,
          brand: 'Marca Uno',
          name: 'Balón 10 kg',
          weightKg: 10,
          listPriceCents: 5200,
          unitPriceCents: 4800,
          discountCents: 400,
          promotionId: 'o00',
          ...line,
        },
      ],
      totalCents: 4800,
      promisedMinutes: 8,
      createdBy: 'u1',
      createdAt: stamp,
    }).lines[0]?.promotionTitle;

  it('reads the title frozen with the promotion', () => {
    expect(lineRead({ promotionTitle: 'Semana del gas' })).toBe('Semana del gas');
  });

  it('reads none in an order made before it was stored', () => {
    expect(lineRead({})).toBeNull();
  });

  it('never puts a title on a line at list price', () => {
    expect(lineRead({ promotionId: null, promotionTitle: 'Falsa oferta' })).toBeNull();
  });
});

// PLAN 3.2
describe('parseReviewNote', () => {
  it('reads the text of the note and when it was written', () => {
    const path = 'distributors/dist-a/private/review';
    expect(parseReviewNote('review', path, { note: 'Revisa el RUC.', writtenAt: stamp })).toEqual({
      note: 'Revisa el RUC.',
      writtenAt: AT,
    });
  });
});

describe('parseInvite', () => {
  const path = 'distributors/dist-a/invites/Invite0000000000000A';
  const INVITE = {
    role: 'driver',
    email: null,
    distributorName: 'Gas Demo',
    status: 'pending',
    createdBy: 'owner-a',
    createdAt: stamp,
    updatedAt: stamp,
  };

  it('reads a waiting invitation, with its distributor taken from the path', () => {
    expect(parseInvite('Invite0000000000000A', path, INVITE)).toEqual({
      id: 'Invite0000000000000A',
      distributorId: 'dist-a',
      role: 'driver',
      email: null,
      distributorName: 'Gas Demo',
      invitedByName: null,
      brandColor: null,
      status: 'pending',
      createdBy: 'owner-a',
      createdAt: AT,
      updatedAt: AT,
      acceptedBy: null,
      acceptedAt: null,
      revokedBy: null,
      revokedAt: null,
    });
  });

  // PLAN §11 (2026-10-15): who invites and in which colour, absent in older invitations.
  it('reads the copies of who invites and of the brand colour', () => {
    const copies = { invitedByName: 'A. Persona', brandColor: '#0a7cff' };
    expect(parseInvite('Invite0000000000000A', path, { ...INVITE, ...copies })).toMatchObject(
      copies,
    );
  });

  it('refuses an invitation with a role it does not know', () => {
    expect(() => parseInvite('x', path, { ...INVITE, role: 'admin' })).toThrow(
      CorruptDocumentError,
    );
  });

  it('refuses an invitation with a status it does not know', () => {
    expect(() => parseInvite('x', path, { ...INVITE, status: 'maybe' })).toThrow(
      CorruptDocumentError,
    );
  });
});

describe('parseHelper', () => {
  const path = 'distributors/dist-a/helpers/h00';

  it('reads a helper', () => {
    const helper = { name: 'P. Ayudante', active: true, createdAt: stamp, updatedAt: stamp };
    expect(parseHelper('h00', path, helper)).toEqual({
      id: 'h00',
      name: 'P. Ayudante',
      active: true,
      createdAt: AT,
      updatedAt: AT,
    });
  });

  it('never offers a helper without the flag', () => {
    expect(parseHelper('h00', path, { name: 'P. Ayudante', createdAt: stamp }).active).toBe(false);
  });
});
