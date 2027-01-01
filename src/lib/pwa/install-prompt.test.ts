import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const ANDROID_CHROME =
  'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15';

type Module = typeof import('./install-prompt');

/** A fresh copy of the module (it keeps the offer in memory) over a fake browser. */
async function setUp({ userAgent = ANDROID_CHROME, maxTouchPoints = 5, standalone = false } = {}) {
  vi.resetModules();
  const target = new EventTarget();
  const values = new Map<string, string>();
  vi.stubGlobal('window', Object.assign(target, { matchMedia: () => ({ matches: standalone }) }));
  vi.stubGlobal('navigator', { userAgent, maxTouchPoints });
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  });
  const module: Module = await import('./install-prompt');
  module.captureInstallPrompt(target as unknown as Window);
  return { module, target };
}

function offer(target: EventTarget, outcome: 'accepted' | 'dismissed' = 'accepted') {
  const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
    prompt: vi.fn(() => Promise.resolve()),
    userChoice: Promise.resolve({ outcome }),
  });
  target.dispatchEvent(event);
  return event;
}

describe('install prompt', () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([
    [IPHONE, 0, true],
    [MAC, 5, true], // an iPad on iPadOS
    [MAC, 0, false], // a Mac
    [ANDROID_CHROME, 5, false],
  ])(
    'tells an Apple phone or tablet apart (%s, %i touch points)',
    async (agent, touch, expected) => {
      const { module } = await setUp();
      expect(module.isAppleMobile(agent, touch)).toBe(expected);
    },
  );

  it('offers nothing on a browser without the install event', async () => {
    const { module } = await setUp();
    expect(module.installKind()).toBe('none');
  });

  it('keeps the browser offer and stops its own mini bar', async () => {
    const { module, target } = await setUp();
    const event = offer(target);
    expect(event.defaultPrevented).toBe(true);
    expect(module.installKind()).toBe('prompt');
  });

  it('opens the dialog once and reports the answer', async () => {
    const { module, target } = await setUp();
    const event = offer(target, 'accepted');
    expect(await module.promptInstall()).toBe(true);
    expect(event.prompt).toHaveBeenCalledOnce();
    expect(module.installKind()).toBe('none');
    expect(await module.promptInstall()).toBe(false);
  });

  it('shows the Share steps on an iPhone', async () => {
    const { module } = await setUp({ userAgent: IPHONE, maxTouchPoints: 5 });
    expect(module.installKind()).toBe('ios');
  });

  it('offers nothing once it runs installed or right after installing', async () => {
    const installed = await setUp({ userAgent: IPHONE, standalone: true });
    expect(installed.module.installKind()).toBe('installed');

    const { module, target } = await setUp();
    offer(target);
    target.dispatchEvent(new Event('appinstalled'));
    expect(module.installKind()).toBe('installed');
  });

  it('remembers "Ahora no" and tells whoever listens', async () => {
    const { module } = await setUp();
    const listener = vi.fn();
    module.subscribeInstall(listener);
    expect(module.isInstallHintDismissed()).toBe(false);
    module.dismissInstallHint();
    expect(module.isInstallHintDismissed()).toBe(true);
    expect(listener).toHaveBeenCalled();
  });

  it.each([
    ['prompt', true],
    ['ios', true],
    ['installed', false],
    ['none', false],
  ] as const)('has something to offer for %s: %s', async (kind, expected) => {
    const { module } = await setUp();
    expect(module.canOfferInstall(kind)).toBe(expected);
  });

  it.each([
    ['prompt', true],
    ['ios', false],
    ['installed', false],
    ['none', false],
  ] as const)('offers the public install button for %s: %s', async (kind, expected) => {
    const { module } = await setUp();
    expect(module.canOfferPublicInstall(kind)).toBe(expected);
  });

  it.each([
    ['prompt', false, true],
    ['prompt', true, false],
    ['ios', false, false],
    ['installed', false, false],
    ['none', false, false],
  ] as const)(
    'shows the home card for %s, closed before %s: %s',
    async (kind, closed, expected) => {
      const { module } = await setUp();
      expect(module.canOfferHomeInstall(kind, closed)).toBe(expected);
    },
  );

  it('takes the public offer away the moment the app is installed', async () => {
    const { module, target } = await setUp();
    const listener = vi.fn();
    module.subscribeInstall(listener);
    offer(target);
    expect(module.canOfferPublicInstall(module.installKind())).toBe(true);
    target.dispatchEvent(new Event('appinstalled'));
    expect(module.canOfferPublicInstall(module.installKind())).toBe(false);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('never offers it on the public pages when it already runs installed', async () => {
    const { module, target } = await setUp({ standalone: true });
    offer(target);
    expect(module.canOfferPublicInstall(module.installKind())).toBe(false);
  });

  it('keeps "asking" while the dialog is open and then says what the person answered', async () => {
    const { module, target } = await setUp();
    let answer: (choice: { outcome: 'accepted' | 'dismissed' }) => void = () => {};
    const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt: () => Promise.resolve(),
      userChoice: new Promise((resolve) => {
        answer = resolve;
      }),
    });
    target.dispatchEvent(event);
    const asked = module.promptInstall();
    expect(module.installAsk()).toBe('asking');
    expect(module.canShowInstallCard(module.installKind(), module.installAsk())).toBe(true);
    answer({ outcome: 'accepted' });
    await asked;
    expect(module.installAsk()).toBe('accepted');
    module.resetInstallAsk();
    expect(module.installAsk()).toBe('idle');
  });

  it('goes back to offering when the browser offers again after a "no"', async () => {
    const { module, target } = await setUp();
    offer(target, 'dismissed');
    await module.promptInstall();
    expect(module.installAsk()).toBe('dismissed');
    offer(target);
    expect(module.installAsk()).toBe('idle');
    expect(module.installKind()).toBe('prompt');
  });

  it('counts a dialog that fails to open as not installed', async () => {
    const { module, target } = await setUp();
    target.dispatchEvent(
      Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
        prompt: () => Promise.reject(new Error('blocked')),
        userChoice: Promise.resolve({ outcome: 'accepted' }),
      }),
    );
    expect(await module.promptInstall()).toBe(false);
    expect(module.installAsk()).toBe('dismissed');
  });

  it.each([
    ['prompt', 'idle', true],
    ['ios', 'idle', true],
    ['none', 'idle', false],
    ['installed', 'idle', false],
    ['none', 'asking', true],
    ['installed', 'accepted', true],
    ['none', 'dismissed', true],
  ] as const)('keeps an install card for %s while %s: %s', async (kind, ask, expected) => {
    const { module } = await setUp();
    expect(module.canShowInstallCard(kind, ask)).toBe(expected);
  });

  it.each([
    ['prompt', 'idle', true],
    ['none', 'asking', true],
    ['installed', 'asking', false],
    ['none', 'accepted', false],
    ['none', 'dismissed', false],
    ['ios', 'idle', false],
  ] as const)('keeps the header button for %s while %s: %s', async (kind, ask, expected) => {
    const { module } = await setUp();
    expect(module.canShowHeaderInstall(kind, ask)).toBe(expected);
  });

  it.each([
    ['none', false, 'asking', true],
    ['installed', false, 'accepted', true],
    ['none', false, 'dismissed', true],
    ['none', true, 'dismissed', false],
  ] as const)(
    'keeps the home card for %s, closed before %s, while %s: %s',
    async (kind, closed, ask, expected) => {
      const { module } = await setUp();
      expect(module.canOfferHomeInstall(kind, closed, ask)).toBe(expected);
    },
  );
});
