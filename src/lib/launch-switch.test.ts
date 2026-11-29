import { afterEach, describe, expect, it, vi } from 'vitest';
import { areOrdersOpen, ordersOpenIn } from './launch-switch';

describe('ordersOpenIn', () => {
  it('is off when nothing is set, in any kind of build', () => {
    expect(ordersOpenIn({})).toBe(false);
    expect(ordersOpenIn({ DEV: true })).toBe(false);
    expect(ordersOpenIn({ VITE_USE_EMULATORS: 'true' })).toBe(false);
  });

  it('is off for a build that is not made for the emulators, even when asked', () => {
    expect(ordersOpenIn({ VITE_ORDERS_OPEN: 'true' })).toBe(false);
    expect(ordersOpenIn({ DEV: false, VITE_ORDERS_OPEN: 'true' })).toBe(false);
  });

  it('is off for any value other than the exact word', () => {
    for (const value of ['1', 'TRUE', 'yes', '', 'false']) {
      expect(ordersOpenIn({ VITE_USE_EMULATORS: 'true', VITE_ORDERS_OPEN: value })).toBe(false);
    }
  });

  it('is on only with the emulators and the explicit request', () => {
    expect(ordersOpenIn({ VITE_USE_EMULATORS: 'true', VITE_ORDERS_OPEN: 'true' })).toBe(true);
    expect(ordersOpenIn({ DEV: true, VITE_ORDERS_OPEN: 'true' })).toBe(true);
  });
});

describe('areOrdersOpen', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('reads the environment of the build', () => {
    vi.stubEnv('VITE_USE_EMULATORS', 'true');
    vi.stubEnv('VITE_ORDERS_OPEN', 'false');
    expect(areOrdersOpen()).toBe(false);
    vi.stubEnv('VITE_ORDERS_OPEN', 'true');
    expect(areOrdersOpen()).toBe(true);
  });
});
