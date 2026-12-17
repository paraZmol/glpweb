import { describe, expect, it } from 'vitest';
import { count, renderStatic, textOf } from '../../../tests/support/render-static';
import type { OrderContact } from '../../domain/orders/contact';
import { BLOCK_COPY } from '../../features/customers/block-messages';
import type { BlockedAccount } from '../../features/customers/block-actions';
import { BlockedAccountRow } from './blocked-account-row';
import { NewOrdersNotice } from './new-orders-notice';

const ACTOR = { uid: 'office-1', role: 'dispatcher' } as const;
const CONTACT: OrderContact = {
  orderId: 'o1',
  customerUid: 'c1',
  customerName: 'R. Vecina',
  customerPhone: '900000052',
  address: { point: { lat: -12.05, lng: -77.04 }, line: 'Jr. Ficticio 45', reference: null },
  createdAt: new Date('2026-12-05T15:00:00Z'),
  trackingKey: null,
};
const account = (change: Partial<BlockedAccount> = {}): BlockedAccount => ({
  block: {
    customerUid: 'c1',
    orderId: 'o1',
    blockedBy: 'office-1',
    blockedAt: new Date('2026-12-05T15:00:00Z'),
    reason: 'Dos pedidos sin recibir',
  },
  contact: CONTACT,
  ...change,
});
const row = (writable: boolean, change: Partial<BlockedAccount> = {}) =>
  renderStatic(
    <ul>
      <BlockedAccountRow
        distributorId="d"
        account={account(change)}
        actor={ACTOR}
        canWrite={writable}
        onUnblocked={() => {}}
      />
    </ul>,
    { path: '/' },
  );

describe('the list of blocked accounts', () => {
  it('names the account by the contact of its order, with the reason and the day', () => {
    const out = textOf(row(true));

    expect(out).toContain('R. Vecina');
    expect(out).toContain('Dos pedidos sin recibir');
    expect(out).toContain('Bloqueada el');
    expect(out).toContain('Desbloquear');
  });

  it('calls an account whose contact is gone by the words of the legal text', () => {
    const out = textOf(row(true, { contact: null }));

    expect(out).toContain(BLOCK_COPY.deletedAccount);
    expect(out).not.toContain('R. Vecina');
  });

  it('says there is no reason when none was written', () => {
    const base = account();
    expect(textOf(row(true, { block: { ...base.block, reason: null } }))).toContain(
      'Sin motivo anotado.',
    );
  });

  it('disables "Desbloquear" and says why while the distributor is read-only', () => {
    const out = row(false);

    expect(count(out, /<button\b[^>]*disabled/)).toBe(1);
    expect(textOf(out)).toContain('solo lectura');
  });
});

describe('the notice of new orders', () => {
  it('stays silent with none and offers to show them otherwise', () => {
    expect(textOf(renderStatic(<NewOrdersNotice count={0} onShow={() => {}} />))).not.toContain(
      'nuevo',
    );
    const out = textOf(renderStatic(<NewOrdersNotice count={2} onShow={() => {}} />));
    expect(out).toContain('Hay 2 pedidos nuevos.');
    expect(out).toContain('Mostrar pedidos nuevos');
  });
});
