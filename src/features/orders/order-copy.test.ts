import { describe, expect, it } from 'vitest';
import { CANCEL_REASONS } from '../../domain/orders/reasons';
import { ORDER_STATUSES } from '../../domain/orders/status';
import {
  assignedCancelNotice,
  cancellationNotice,
  CUSTOMER_REASON_LABELS,
  STATUS_COPY,
} from './order-copy';

describe('words of the order screens', () => {
  it('has a customer label for every reason of a cancellation and a line for every status', () => {
    expect(Object.keys(CUSTOMER_REASON_LABELS).sort()).toEqual([...CANCEL_REASONS].sort());
    expect(Object.keys(STATUS_COPY).sort()).toEqual([...ORDER_STATUSES].sort());
  });

  it('says the customer cancelled in the first person', () => {
    expect(cancellationNotice('customerRequest', 'Gas Demo Norte', null)).toBe(
      'Cancelaste tu pedido.',
    );
  });

  it('says why the distributor cancelled, with the labels of the customer', () => {
    expect(cancellationNotice('outOfStock', 'Gas Demo Norte', null)).toBe(
      'Gas Demo Norte canceló tu pedido. Motivo: No tenía el producto disponible',
    );
    expect(cancellationNotice('outOfCoverage', 'Gas Demo Norte', null)).toContain(
      'Tu dirección queda fuera de su zona',
    );
  });

  it('reads the note of "other" from the log and never invents one', () => {
    expect(cancellationNotice('other', 'Gas Demo Norte', 'Cerramos por hoy')).toBe(
      'Gas Demo Norte canceló tu pedido. Motivo: Otro motivo: Cerramos por hoy',
    );
    expect(cancellationNotice('other', 'Gas Demo Norte', null)).toBe(
      'Gas Demo Norte canceló tu pedido. Motivo: Otro motivo',
    );
  });

  it('sends a customer whose order has a driver to the phone of the distributor', () => {
    expect(assignedCancelNotice('Gas Demo Norte', '900 000 011')).toBe(
      'Tu pedido ya tiene repartidor. Para cancelarlo, llama a Gas Demo Norte: 900 000 011.',
    );
  });
});
