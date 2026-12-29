import { describe, expect, it } from 'vitest';
import type { Order } from '../../domain/orders/order';
import { ORDER_STATUSES } from '../../domain/orders/status';
import type { Shift } from '../../domain/shifts/shift';
import {
  arrivedOrdersText,
  arrivedShiftsText,
  isAssignedNews,
  isOfferNews,
  isOrderNews,
  isShiftNews,
  isStatusNews,
  spotNews,
  stillNews,
} from './news';

// PLAN 7.4: what deserves a sound, and everything that never does.

const ME = 'me';
const listOf = (...ids: string[]) => ids.map((id) => ({ id }));
const anything = () => true;
/** How many news each list of the sequence brings. */
function countsOf(lists: { id: string }[][], isNews: (item: { id: string }) => boolean = anything) {
  let seen: ReadonlySet<string> | null = null;
  return lists.map((items) => {
    const next = spotNews(seen, items, isNews);
    seen = next.seen;
    return next.count;
  });
}

describe('spotNews', () => {
  it('says nothing of the first list, whatever it holds', () => {
    expect(countsOf([listOf('a', 'b')])).toEqual([0]);
  });

  it('tells an item that arrives after an empty first list', () => {
    expect(countsOf([[], listOf('a')])).toEqual([0, 1]);
  });

  it('tells each item once, however many times the list comes again', () => {
    expect(countsOf([listOf('a'), listOf('b', 'a'), listOf('b', 'a')])).toEqual([0, 1, 0]);
  });

  it('counts together what piled up: one notice', () => {
    expect(countsOf([listOf('a'), listOf('d', 'c', 'b', 'a')])).toEqual([0, 3]);
  });

  it('says nothing of an item that leaves', () => {
    expect(countsOf([listOf('a', 'b'), listOf('a')])).toEqual([0, 0]);
  });

  it('says nothing of an item that leaves and comes back (the network, a driver taken off)', () => {
    expect(countsOf([listOf('a'), [], listOf('a')])).toEqual([0, 0, 0]);
  });

  it('leaves out what is not worth telling and does not tell it later either', () => {
    let isWorthIt = false;
    const isNews = () => isWorthIt;
    const first = spotNews(null, listOf('a'), isNews);
    const second = spotNews(first.seen, listOf('mine', 'a'), isNews);
    isWorthIt = true;
    const third = spotNews(second.seen, listOf('mine', 'a'), isNews);

    expect([second.count, third.count]).toEqual([0, 0]);
  });
});

// role-walker 2026-12-29: a notice held behind the receipt told of an order already gone.
describe('stillNews', () => {
  it('names which items of a list are new', () => {
    expect(spotNews(new Set(['a']), listOf('a', 'b', 'c'), anything).ids).toEqual(['b', 'c']);
  });

  it('counts the held news still on the list', () => {
    expect(stillNews(['b', 'c'], listOf('a', 'b', 'c'), anything)).toBe(2);
  });

  it('drops the ones gone meanwhile (cancelled, taken by somebody else)', () => {
    expect(stillNews(['b', 'c'], listOf('a', 'c'), anything)).toBe(1);
    expect(stillNews(['b'], listOf('a'), anything)).toBe(0);
  });

  it('drops the ones still there that stopped being worth telling', () => {
    expect(stillNews(['b'], listOf('b'), () => false)).toBe(0);
  });
});

const order = (fields: Partial<Order>) =>
  ({
    id: 'o1',
    status: 'pending',
    customerUid: ME,
    createdBy: 'customer',
    cancellation: null,
    ...fields,
  }) as Order;

describe('isOrderNews', () => {
  it('is a pending order somebody else made', () => {
    expect(isOrderNews(order({}), ME)).toBe(true);
  });

  it('is not the order of a call this same person took', () => {
    expect(isOrderNews(order({ createdBy: ME }), ME)).toBe(false);
  });

  it.each(ORDER_STATUSES.filter((status) => status !== 'pending'))(
    'is not an order first seen as %s',
    (status) => {
      expect(isOrderNews(order({ status }), ME)).toBe(false);
    },
  );
});

describe('isOfferNews (the driver)', () => {
  const asking = (quantity: number) =>
    order({ lines: [{ productId: 'p00', name: 'Balón 10 kg', quantity }] as Order['lines'] });
  const free = { canAccept: true, approvedLoad: { p00: 3 } };

  it('is an order its approved load covers, up to the last cylinder', () => {
    expect(isOfferNews(asking(2), ME, free)).toBe(true);
    expect(isOfferNews(asking(3), ME, free)).toBe(true);
  });

  it('is not an order its load cannot cover, nor any with no approved load', () => {
    expect(isOfferNews(asking(5), ME, free)).toBe(false);
    expect(isOfferNews(asking(1), ME, { ...free, approvedLoad: null })).toBe(false);
  });

  it('is nothing while the driver may not take orders', () => {
    expect(isOfferNews(asking(1), ME, { ...free, canAccept: false })).toBe(false);
  });
});

describe('isShiftNews', () => {
  const shift = (fields: Partial<Shift>) =>
    ({ id: 's1', status: 'requested', driverUid: 'driver', ...fields }) as Shift;

  it('is a departure of somebody else that waits for the office', () => {
    expect(isShiftNews(shift({}), ME)).toBe(true);
  });

  it('is not the own departure, nor one already answered', () => {
    expect(isShiftNews(shift({ driverUid: ME }), ME)).toBe(false);
    expect(isShiftNews(shift({ status: 'approved' }), ME)).toBe(false);
  });
});

describe('isStatusNews', () => {
  it('is each step somebody else takes, also back to waiting for a driver', () => {
    const assigned = order({ status: 'assigned' });
    expect(isStatusNews(order({}), assigned, ME)).toBe(true);
    expect(isStatusNews(assigned, order({}), ME)).toBe(true);
  });

  it('is the cancelling by the distributor, not the own one', () => {
    const cancelledFor = (reason: 'outOfStock' | 'customerRequest') =>
      order({ status: 'cancelled', cancellation: { reason } });
    expect(isStatusNews(order({}), cancelledFor('outOfStock'), ME)).toBe(true);
    expect(isStatusNews(order({}), cancelledFor('customerRequest'), ME)).toBe(false);
  });

  it('is not the first answer, the same status, another order nor an order that is gone', () => {
    expect(isStatusNews(null, order({}), ME)).toBe(false);
    expect(isStatusNews(order({}), order({ totalCents: 1 }), ME)).toBe(false);
    expect(isStatusNews(order({ id: 'o0' }), order({ status: 'assigned' }), ME)).toBe(false);
    expect(isStatusNews(order({}), null, ME)).toBe(false);
  });

  it('is not an order of somebody else (the office opening the link of a customer)', () => {
    const others = { customerUid: 'customer' };
    expect(isStatusNews(order(others), order({ ...others, status: 'assigned' }), ME)).toBe(false);
  });
});

describe('isAssignedNews', () => {
  const nothing = { orderId: null };
  const holding = (orderId: string) => ({ orderId });

  it('is an order that comes to a free driver, or instead of the one in hand', () => {
    expect(isAssignedNews(nothing, holding('o1'), null)).toBe(true);
    expect(isAssignedNews(holding('o1'), holding('o2'), null)).toBe(true);
  });

  it('is not the order the driver accepted itself', () => {
    expect(isAssignedNews(nothing, holding('o1'), 'o1')).toBe(false);
  });

  it('is an order of the office that comes while the driver was accepting another', () => {
    expect(isAssignedNews(nothing, holding('o2'), 'o1')).toBe(true);
  });

  it('is not what was there in the first answer, the same order again, nor having nothing', () => {
    expect(isAssignedNews(null, holding('o1'), null)).toBe(false);
    expect(isAssignedNews(holding('o1'), holding('o1'), null)).toBe(false);
    expect(isAssignedNews(holding('o1'), nothing, null)).toBe(false);
  });
});

describe('texts', () => {
  it('say one and several', () => {
    expect([1, 3].map(arrivedOrdersText)).toEqual([
      'Entró un pedido nuevo.',
      'Entraron 3 pedidos nuevos.',
    ]);
    expect([1, 2].map(arrivedShiftsText)).toEqual([
      'Hay una salida nueva por aprobar.',
      'Hay 2 salidas nuevas por aprobar.',
    ]);
  });
});
