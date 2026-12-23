import { afterEach, describe, expect, it, vi } from 'vitest';
import { noteSignedIn, onSignedInChanged, seemsSignedIn } from './session-hint';

describe('the hint that this tab has seen a signed-in account', () => {
  afterEach(() => noteSignedIn(false));

  it('tells a screen already shown when the session arrives, and when it leaves', () => {
    const listener = vi.fn();
    const stop = onSignedInChanged(listener);

    noteSignedIn(true);
    expect(seemsSignedIn()).toBe(true);
    noteSignedIn(false);

    expect(listener).toHaveBeenCalledTimes(2);
    stop();
  });

  it('stays quiet when the answer does not change (token renewals of the same account)', () => {
    noteSignedIn(true);
    const listener = vi.fn();
    const stop = onSignedInChanged(listener);

    noteSignedIn(true);

    expect(listener).not.toHaveBeenCalled();
    stop();
  });

  it('stops calling back once told to', () => {
    const listener = vi.fn();
    onSignedInChanged(listener)();

    noteSignedIn(true);

    expect(listener).not.toHaveBeenCalled();
  });
});
