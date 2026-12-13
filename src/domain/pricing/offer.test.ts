// PLAN 4.2 (user 2026-12-13): which promotion the order form shows on each product.
import { describe, expect, it } from 'vitest';
import { CATALOG, NOW, promotion } from '../../../tests/support/pricing-fixtures';
import { promotionOnOffer } from './offer';

const P10 = CATALOG[0]!;

describe('promotionOnOffer', () => {
  it('shows the promotion that applies to that product and way of selling', () => {
    const special = promotion();
    expect(promotionOnOffer(P10, 'refill', [special], NOW)).toBe(special);
    expect(promotionOnOffer(P10, 'full', [special], NOW)).toBeNull();
  });

  it('shows the one that saves the most per unit when two apply', () => {
    const special = promotion({ id: 'o00' });
    const deeper = promotion({ id: 'o01', deal: { type: 'amountOff', amountCents: 1000 } });
    expect(promotionOnOffer(P10, 'refill', [special, deeper], NOW)).toBe(deeper);
  });

  it('counts "lleva 2, paga 1" by the unit of its group', () => {
    const special = promotion({ id: 'o00' });
    const twoForOne = promotion({
      id: 'o01',
      deal: { type: 'buyXPayY', buyUnits: 2, payUnits: 1 },
      totalUnits: 10,
    });
    expect(promotionOnOffer(P10, 'refill', [special, twoForOne], NOW)).toBe(twoForOne);
  });

  it('breaks a tie by the lowest slot', () => {
    const second = promotion({ id: 'o02' });
    const first = promotion({ id: 'o01' });
    expect(promotionOnOffer(P10, 'refill', [second, first], NOW)).toBe(first);
  });

  it('shows nothing for a promotion that ended or a product not sold that way', () => {
    const ended = promotion({ endsAt: new Date(NOW.getTime() - 1) });
    expect(promotionOnOffer(P10, 'refill', [ended], NOW)).toBeNull();
    expect(promotionOnOffer(CATALOG[1]!, 'full', [promotion()], NOW)).toBeNull();
  });
});
