import { describe, expect, it } from 'vitest';
import { DEFAULT_BRAND_COLOR } from './constants';
import { UNLISTED_NAME, unlistedDistributor } from './unlisted';

describe('unlistedDistributor', () => {
  it('keeps only the id and the slug and invents no contact or name', () => {
    const stand = unlistedDistributor('d1', 'gas-x');

    expect(stand).toMatchObject({
      id: 'd1',
      slug: 'gas-x',
      name: UNLISTED_NAME,
      contactPhone: '',
      whatsapp: '',
      brandColor: DEFAULT_BRAND_COLOR,
      acceptingOrders: false,
      complaintsBookUrl: null,
    });
  });
});
