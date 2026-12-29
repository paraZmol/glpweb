// PLAN 10.2b-a — "Download my data": the file the browser builds.
import { describe, expect, it } from 'vitest';
import { EXPORT_ORDER_LIMIT, EXPORT_STAFF_RECORD_LIMIT, INTERNAL_FIELDS } from './constants';
import {
  type AccountExportSource,
  buildAccountExport,
  capOrders,
  exportFileName,
  type ExportedOrder,
  keepMostRecentRecords,
  ownedDistributorIdsOf,
  serializeAccountExport,
  staffReachOf,
  type StoredRecord,
  logEntryJson,
  withoutInternalFields,
} from './data-export';
import { FULL_COPY_NOTE, NOT_INCLUDED, truncationNotice } from './data-export-notes';

const D = 'dist-a';
const UID = 'customer';
const NOW = new Date('2026-12-29T15:00:00Z');

const record = (path: string, data: StoredRecord['data'] = {}): StoredRecord => ({ path, data });
const orderAt = (id: string, createdAt: string | null): StoredRecord =>
  record(`distributors/${D}/orders/${id}`, { customerUid: UID, createdAt });
const none = { items: [], hasMore: false };

function sourceWith(change: Partial<AccountExportSource> = {}): AccountExportSource {
  return {
    uid: UID,
    signInAccount: { uid: UID, email: 'customer@example.com' },
    profile: { displayName: 'Persona Demo', phone: null },
    addresses: [],
    legalAcceptances: [],
    memberships: [],
    isPlatformAdmin: false,
    foundedDistributors: [],
    orders: none,
    liveOrders: [],
    shifts: none,
    driverShiftPointers: [],
    shiftSettlements: none,
    stockAdjustments: none,
    ...change,
  };
}

describe('withoutInternalFields', () => {
  it.each([...INTERNAL_FIELDS])('drops %s', (field) => {
    expect(withoutInternalFields({ status: 'delivered', [field]: 'x' })).toEqual({
      status: 'delivered',
    });
  });

  it('keeps every other field as it is, nested maps included', () => {
    const data = { note: 'Ñandú 🚚', payment: { method: 'yape', amountCents: 10400 }, at: null };

    expect(withoutInternalFields(data)).toEqual(data);
  });

  it('leaves an empty document empty', () => {
    expect(withoutInternalFields({})).toEqual({});
  });
});

describe('ownedDistributorIdsOf', () => {
  it('reads the founded distributors of the profile', () => {
    expect(ownedDistributorIdsOf({ ownedDistributorIds: ['d1', 'd2'] })).toEqual(['d1', 'd2']);
  });

  it.each([
    ['no profile', null],
    ['a profile without the list', { displayName: 'Persona Demo' }],
    ['a list that is not one', { ownedDistributorIds: 'd1' }],
  ])('gives nothing for %s', (_case, profile) => {
    expect(ownedDistributorIdsOf(profile)).toEqual([]);
  });

  it('skips an entry that is not text', () => {
    expect(ownedDistributorIdsOf({ ownedDistributorIds: ['d1', 7, null] })).toEqual(['d1']);
  });
});

describe('staffReachOf', () => {
  it.each([
    ['owner', { shifts: true, stockAdjustments: true }],
    ['dispatcher', { shifts: false, stockAdjustments: true }],
    ['driver', { shifts: true, stockAdjustments: false }],
  ])('opens what the rules let an active %s read', (role, reach) => {
    expect(staffReachOf({ role, active: true })).toEqual(reach);
  });

  it.each([
    ['an inactive member', { role: 'owner', active: false }],
    ['a member without the active flag', { role: 'owner' }],
    ['an unknown role', { role: 'admin', active: true }],
    ['a role that is not text', { role: 7, active: true }],
  ])('opens nothing for %s', (_case, membership) => {
    expect(staffReachOf(membership)).toEqual({ shifts: false, stockAdjustments: false });
  });
});

describe('capOrders (provisional cap of the orders)', () => {
  it('keeps every order under the cap, newest first', () => {
    const orders = [orderAt('o1', '2026-01-01T00:00:00Z'), orderAt('o2', '2026-03-01T00:00:00Z')];

    const capped = capOrders(orders, 2);

    expect(capped.items.map((order) => order.path.split('/').at(-1))).toEqual(['o2', 'o1']);
    expect(capped.hasMore).toBe(false);
  });

  it('keeps the most recent ones and says there were more', () => {
    const orders = [
      orderAt('old', '2025-01-01T00:00:00Z'),
      orderAt('new', '2026-12-01T00:00:00Z'),
      orderAt('mid', '2026-06-01T00:00:00Z'),
    ];

    const capped = capOrders(orders, 2);

    expect(capped.items.map((order) => order.path.split('/').at(-1))).toEqual(['new', 'mid']);
    expect(capped.hasMore).toBe(true);
  });

  it('puts an order without a readable date last', () => {
    const orders = [orderAt('undated', null), orderAt('dated', '2026-01-01T00:00:00Z')];

    const capped = capOrders(orders, 1);

    expect(capped.items.map((order) => order.path.split('/').at(-1))).toEqual(['dated']);
  });

  it('uses the provisional cap by default', () => {
    expect(EXPORT_ORDER_LIMIT).toBe(2_000);
    const orders = Array.from({ length: EXPORT_ORDER_LIMIT + 1 }, (_, i) =>
      orderAt(`o${i}`, new Date(Date.UTC(2026, 0, 1) + i * 60_000).toISOString()),
    );

    const capped = capOrders(orders);

    expect(capped.items).toHaveLength(EXPORT_ORDER_LIMIT);
    expect(capped.items.at(-1)?.path).toBe(`distributors/${D}/orders/o1`);
    expect(capped.hasMore).toBe(true);
  });

  it('gives nothing for no orders', () => {
    expect(capOrders([])).toEqual({ items: [], hasMore: false });
  });
});

describe('keepMostRecentRecords', () => {
  it('sorts by the field it is given', () => {
    const settlements = [
      record('s/a', { settledAt: '2026-01-02T00:00:00Z', createdAt: '2026-05-01T00:00:00Z' }),
      record('s/b', { settledAt: '2026-01-03T00:00:00Z', createdAt: '2026-01-01T00:00:00Z' }),
    ];

    const capped = keepMostRecentRecords(settlements, 'settledAt', 1);

    expect(capped).toEqual({ items: [settlements[1]], hasMore: true });
  });
});

describe('buildAccountExport', () => {
  const fullOrder: ExportedOrder = {
    order: record(`distributors/${D}/orders/o1`, { status: 'delivered', lastEntryId: 'e9' }),
    contact: record(`distributors/${D}/orderContacts/o1`, { customerName: 'Persona Demo' }),
    history: [record(`distributors/${D}/orders/o1/history/e1`, { to: 'pending', note: null })],
    rating: record(`distributors/${D}/ratings/o1`, { score: 5 }),
  };

  it('names the file shape, the moment and the account', () => {
    const file = buildAccountExport(sourceWith(), NOW);

    expect(file).toMatchObject({
      format: 'hornilla-mis-datos',
      formatVersion: 1,
      exportedAt: '2026-12-29T15:00:00.000Z',
      uid: UID,
    });
  });

  it('carries each order with its contact, its log and its rating, without internal fields', () => {
    const file = buildAccountExport(
      sourceWith({ orders: { items: [fullOrder], hasMore: false } }),
      NOW,
    );

    expect(file.orders).toEqual([
      {
        path: `distributors/${D}/orders/o1`,
        status: 'delivered',
        contact: { path: `distributors/${D}/orderContacts/o1`, customerName: 'Persona Demo' },
        history: [{ path: `distributors/${D}/orders/o1/history/e1`, to: 'pending' }],
        rating: { path: `distributors/${D}/ratings/o1`, score: 5 },
      },
    ]);
  });

  it('keeps an order whose contact and rating are missing', () => {
    const bare = { ...fullOrder, contact: null, rating: null, history: [] };

    const file = buildAccountExport(sourceWith({ orders: { items: [bare], hasMore: false } }), NOW);

    expect(file.orders).toEqual([
      {
        path: `distributors/${D}/orders/o1`,
        status: 'delivered',
        contact: null,
        history: [],
        rating: null,
      },
    ]);
  });

  it('drops the invitation code a membership used', () => {
    const membership = record(`distributors/${D}/members/${UID}`, {
      role: 'driver',
      inviteId: 'X'.repeat(20),
    });

    const file = buildAccountExport(sourceWith({ memberships: [membership] }), NOW);

    expect(file.memberships).toEqual([
      { path: `distributors/${D}/members/${UID}`, role: 'driver' },
    ]);
  });

  it('drops the reviewed versions and the approving admin from the control of a founded distributor', () => {
    const founded = {
      distributorId: D,
      publicProfile: { name: 'Gas Demo' },
      control: {
        ownerUid: UID,
        reviewedProfileAt: 'v1',
        reviewedSettingsAt: 'v2',
        approvedBy: 'admin',
      },
      privateSettings: { ownerUid: UID },
      reviewNote: null,
    };

    const file = buildAccountExport(sourceWith({ foundedDistributors: [founded] }), NOW);

    expect(file.foundedDistributors).toEqual([
      {
        distributorId: D,
        publicProfile: { name: 'Gas Demo' },
        control: { ownerUid: UID },
        privateSettings: { ownerUid: UID },
        reviewNote: null,
      },
    ]);
  });

  it('says nothing was cut when no list reached its cap', () => {
    expect(buildAccountExport(sourceWith(), NOW).notices).toEqual([]);
  });

  it('says which lists were cut and at how many', () => {
    const cut = { items: [], hasMore: true };

    const file = buildAccountExport(sourceWith({ orders: cut, shiftSettlements: cut }), NOW);

    expect(file.notices).toEqual([
      truncationNotice('orders', EXPORT_ORDER_LIMIT),
      truncationNotice('shiftSettlements', EXPORT_STAFF_RECORD_LIMIT),
    ]);
  });

  it('lists what it leaves out, the blocks first (provisional decision), and how to ask for it', () => {
    const file = buildAccountExport(sourceWith(), NOW);

    expect(file.notIncluded).toEqual(NOT_INCLUDED);
    expect(NOT_INCLUDED[0]).toMatch(/bloqueos/);
    expect(NOT_INCLUDED).toContain(
      'Las notas de la bitácora de tus pedidos, salvo el motivo de una cancelación.',
    );
    expect(NOT_INCLUDED).toContain(
      'Las cifras de tus entregas en los resúmenes diarios de una distribuidora.',
    );
    expect(file.fullCopy).toBe(FULL_COPY_NOTE);
  });

  it('carries no profile when the account never accepted the terms', () => {
    expect(buildAccountExport(sourceWith({ profile: null }), NOW).profile).toBeNull();
  });
});

describe('logEntryJson (provisional: notes only on a cancellation)', () => {
  const entry = (to: string, note: string | null) =>
    record(`distributors/${D}/orders/o1/history/e1`, { to, note, byRole: 'dispatcher' });

  it('keeps the note of the change to cancelled', () => {
    expect(logEntryJson(entry('cancelled', 'No había nadie'))).toMatchObject({
      to: 'cancelled',
      note: 'No había nadie',
    });
  });

  it.each(['pending', 'assigned', 'onTheWay', 'arrived', 'delivered'])(
    'drops the note of the change to %s',
    (to) => {
      expect(logEntryJson(entry(to, 'Nota del personal'))).not.toHaveProperty('note');
    },
  );

  it('keeps every note when the decision is turned off', () => {
    expect(logEntryJson(entry('delivered', 'Nota del personal'), false)).toMatchObject({
      note: 'Nota del personal',
    });
  });
});

describe('truncationNotice', () => {
  it.each([
    ['orders', 'Tienes más de 2,000 pedidos: este archivo trae solo los 2,000 más recientes.'],
    [
      'shiftSettlements',
      'Tienes más de 2,000 liquidaciones: este archivo trae solo las 2,000 más recientes.',
    ],
  ] as const)('words the cut of %s with its article', (section, text) => {
    expect(truncationNotice(section, 2_000)).toBe(text);
  });
});

describe('exportFileName', () => {
  it.each([
    ['2026-12-29T15:00:00Z', 'hornilla-mis-datos-2026-12-29.json'],
    // 11:30 p. m. of the 31st in Peru is already January 1 in UTC.
    ['2027-01-01T04:30:00Z', 'hornilla-mis-datos-2026-12-31.json'],
    ['2027-01-01T05:00:00Z', 'hornilla-mis-datos-2027-01-01.json'],
  ])('names the file by the day in Peru (%s)', (instant, name) => {
    expect(exportFileName(new Date(instant))).toBe(name);
  });
});

describe('serializeAccountExport', () => {
  it('writes indented JSON that reads back the same, ending with a new line', () => {
    const file = buildAccountExport(sourceWith(), NOW);

    const text = serializeAccountExport(file);

    expect(text.endsWith('}\n')).toBe(true);
    expect(text).toContain('\n  "format": "hornilla-mis-datos"');
    expect(JSON.parse(text)).toEqual(file);
  });
});
