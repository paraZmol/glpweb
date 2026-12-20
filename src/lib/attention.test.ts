import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// PLAN 7.4. Runs without a browser: the page, the phone and Web Audio are stand-ins.

const param = () => ({
  value: 0,
  setValueAtTime: vi.fn(),
  exponentialRampToValueAtTime: vi.fn(),
});
const chain = <T extends object>(node: T) => ({ ...node, connect: (next: unknown) => next });

/** A sound device that, like a phone, only starts if `allows` says so. */
function fakeAudio(allows: () => Promise<void>) {
  const notes: { start: ReturnType<typeof vi.fn>; onended?: () => void }[] = [];
  const contexts: { suspend: ReturnType<typeof vi.fn> }[] = [];
  class FakeAudioContext {
    currentTime = 0;
    destination = {};
    resume = vi.fn(allows);
    suspend = vi.fn(async () => {});
    constructor() {
      contexts.push(this);
    }
    createGain = () => chain({ gain: param() });
    createOscillator = () => {
      const note = chain({ type: '', frequency: param(), start: vi.fn(), stop: vi.fn() });
      notes.push(note);
      return note;
    };
  }
  return { FakeAudioContext, notes, contexts };
}

const vibrate = vi.fn((_pattern: number[]) => true);
let page: EventTarget & { visibilityState: string };
let nowMs = 0;

/** A fresh module each time: it remembers the device and the last notice. */
const load = () => import('./attention');
const touch = async () => {
  page.dispatchEvent(new Event('click'));
  await settle();
};
const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

beforeEach(() => {
  vi.resetModules();
  vibrate.mockClear();
  page = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  nowMs = 10_000;
  vi.spyOn(performance, 'now').mockImplementation(() => nowMs);
  vi.stubGlobal('document', page);
  vi.stubGlobal('navigator', { vibrate });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('signalAttention', () => {
  it('vibrates and plays its notes once the person has touched the page', async () => {
    const { FakeAudioContext, notes } = fakeAudio(async () => {});
    vi.stubGlobal('AudioContext', FakeAudioContext);
    const { armSound, signalAttention } = await load();
    armSound();
    await touch();

    signalAttention();
    await settle();

    expect(vibrate).toHaveBeenCalledTimes(1);
    expect(notes).toHaveLength(2);
    expect(notes.every((note) => note.start.mock.calls.length === 1)).toBe(true);
  });

  it('creates no sound device before the first touch, and only one however often it is armed', async () => {
    const { FakeAudioContext, contexts } = fakeAudio(async () => {});
    vi.stubGlobal('AudioContext', FakeAudioContext);
    const { armSound, signalAttention } = await load();
    armSound();
    armSound();
    signalAttention();
    await settle();
    expect(contexts).toHaveLength(0);

    await touch();
    await touch();

    expect(contexts).toHaveLength(1);
  });

  it('lets the sound device rest when the notes end', async () => {
    const { FakeAudioContext, notes, contexts } = fakeAudio(async () => {});
    vi.stubGlobal('AudioContext', FakeAudioContext);
    const { armSound, signalAttention } = await load();
    armSound();
    await touch();
    signalAttention();
    await settle();
    const rests = contexts[0]!.suspend;
    rests.mockClear();

    notes[0]?.onended?.();
    expect(rests).not.toHaveBeenCalled();
    notes[1]?.onended?.();

    expect(rests).toHaveBeenCalledTimes(1);
  });

  it('is one notice for several in a row, and a new one after a while', async () => {
    const { signalAttention } = await load();

    signalAttention();
    nowMs += 2_999;
    signalAttention();
    expect(vibrate).toHaveBeenCalledTimes(1);
    nowMs += 1;
    signalAttention();

    expect(vibrate).toHaveBeenCalledTimes(2);
  });

  it('does nothing while the app is not in sight', async () => {
    const { signalAttention } = await load();
    page.visibilityState = 'hidden';

    signalAttention();

    expect(vibrate).not.toHaveBeenCalled();
  });

  it('does not ask to vibrate before any touch', async () => {
    vi.stubGlobal('navigator', { vibrate, userActivation: { hasBeenActive: false } });
    const { signalAttention } = await load();

    signalAttention();

    expect(vibrate).not.toHaveBeenCalled();
  });

  it('is silent, without an error, where there is neither vibration nor sound', async () => {
    vi.stubGlobal('navigator', {});
    vi.stubGlobal('AudioContext', undefined);
    const { armSound, signalAttention } = await load();
    armSound();
    await touch();

    expect(() => signalAttention()).not.toThrow();
    await settle();
  });

  it('stays quiet when the browser refuses the sound, and tries again with the next touch', async () => {
    let isAllowed = false;
    const refusal = () => (isAllowed ? Promise.resolve() : Promise.reject(new Error('refused')));
    const { FakeAudioContext, notes } = fakeAudio(refusal);
    vi.stubGlobal('AudioContext', FakeAudioContext);
    const { armSound, signalAttention } = await load();
    armSound();
    await touch();
    signalAttention();
    await settle();
    expect(notes).toHaveLength(0);

    isAllowed = true;
    await touch();
    nowMs += 5_000;
    signalAttention();
    await settle();

    expect(notes).toHaveLength(2);
  });

  it('does not play a sound the browser lets out too late', async () => {
    let letOut = () => {};
    const isHeld = { now: false };
    const { FakeAudioContext, notes } = fakeAudio(() =>
      isHeld.now ? new Promise<void>((resolve) => (letOut = resolve)) : Promise.resolve(),
    );
    vi.stubGlobal('AudioContext', FakeAudioContext);
    const { armSound, signalAttention } = await load();
    armSound();
    await touch();
    isHeld.now = true;
    signalAttention();
    await settle();

    nowMs += 60_000;
    letOut();
    await settle();

    expect(notes).toHaveLength(0);
  });
});
