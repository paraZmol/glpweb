import { describe, expect, it, vi } from 'vitest';
import { createUpdateChecks, RETURN_CHECK_MS } from './update-checks';

const MINUTE_MS = 60_000;

function setUp() {
  const state = { nowMs: 0, isOnline: true, isVisible: true };
  const update = vi.fn(() => Promise.resolve());
  const checks = createUpdateChecks({
    update,
    isOnline: () => state.isOnline,
    isVisible: () => state.isVisible,
    now: () => state.nowMs,
  });
  return { state, update, checks };
}

describe('update checks', () => {
  it('asks on each hourly tick while the tab is visible and online', () => {
    const { update, checks } = setUp();
    checks.onTick();
    expect(update).toHaveBeenCalledTimes(1);
  });

  it('skips the tick of a hidden tab or with no signal', () => {
    const { state, update, checks } = setUp();
    state.isVisible = false;
    checks.onTick();
    state.isVisible = true;
    state.isOnline = false;
    checks.onTick();
    expect(update).not.toHaveBeenCalled();
  });

  it('asks when the tab is seen again after a long while hidden', () => {
    const { state, update, checks } = setUp();
    state.nowMs = 2 * RETURN_CHECK_MS;
    checks.onVisibilityChange();
    expect(update).toHaveBeenCalledTimes(1);
  });

  it('asks at most once in the brake time, however often the tab comes back', () => {
    const { state, update, checks } = setUp();
    state.nowMs = RETURN_CHECK_MS;
    checks.onVisibilityChange();
    for (const minutes of [1, 4, 9]) {
      state.nowMs = RETURN_CHECK_MS + minutes * MINUTE_MS;
      checks.onVisibilityChange();
    }
    expect(update).toHaveBeenCalledTimes(1);
  });

  it('does not ask right after the worker was registered (that already asked)', () => {
    const { state, update, checks } = setUp();
    state.nowMs = MINUTE_MS;
    checks.onVisibilityChange();
    expect(update).not.toHaveBeenCalled();
  });

  it('does not ask when the change is the tab going hidden', () => {
    const { state, update, checks } = setUp();
    state.nowMs = 2 * RETURN_CHECK_MS;
    state.isVisible = false;
    checks.onVisibilityChange();
    expect(update).not.toHaveBeenCalled();
  });

  it('a failed check ends quietly', async () => {
    const { checks, update } = setUp();
    update.mockImplementationOnce(() => Promise.reject(new Error('offline')));
    expect(() => checks.onTick()).not.toThrow();
    await Promise.resolve();
  });
});
