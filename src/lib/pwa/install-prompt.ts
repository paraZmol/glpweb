// Installing Hornilla on the device (PLAN 7.1). Android and desktop Chromium browsers hand the
// page a `beforeinstallprompt` event that opens their own install dialog; iPhone and iPad have
// no such event, only "Compartir → Agregar a inicio" by hand. Other browsers (Firefox, Safari on
// a Mac) install from their own menu, or not at all: the app offers nothing there.

/** Chromium's install event; not in the DOM types because it is not a standard. */
interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/** What the app can offer on this device. */
export type InstallKind = 'prompt' | 'ios' | 'installed' | 'none';

/**
 * Where the browser's dialog stands. It outlives the event (used once): a card keeps saying what
 * happened while the dialog is open and after the person answered.
 */
export type InstallAsk = 'idle' | 'asking' | 'accepted' | 'dismissed';

const DISMISSED_KEY = 'hornilla.installHintDismissed';
const DISMISSED = '1';

let deferred: InstallPromptEvent | null = null;
let isInstalledNow = false;
let ask: InstallAsk = 'idle';
const listeners = new Set<() => void>();

const notify = () => listeners.forEach((listener) => listener());

function setAsk(next: InstallAsk): void {
  ask = next;
  notify();
}

/**
 * Keeps the install event for later. Called once from `main.tsx`, before React: the browser
 * fires it as soon as the page qualifies, long before the screen that offers to install exists.
 */
export function captureInstallPrompt(target: Window = window): void {
  target.addEventListener('beforeinstallprompt', (event) => {
    // Without this Chromium shows its own mini bar on the phone, which is what we replace.
    event.preventDefault();
    deferred = event as InstallPromptEvent;
    // A new offer after a "no": the card goes back to offering, no reload needed.
    if (ask === 'dismissed') ask = 'idle';
    notify();
  });
  target.addEventListener('appinstalled', () => {
    deferred = null;
    isInstalledNow = true;
    notify();
  });
}

export function subscribeInstall(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The app is already open as an installed app (from the home screen or the desktop). */
function runsInstalled(): boolean {
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return iosStandalone || window.matchMedia('(display-mode: standalone)').matches;
}

/** iPhone, iPod or iPad (an iPad on iPadOS says it is a Mac with a touch screen). */
export function isAppleMobile(userAgent: string, maxTouchPoints: number): boolean {
  if (/iPhone|iPad|iPod/.test(userAgent)) return true;
  return /Macintosh/.test(userAgent) && maxTouchPoints > 1;
}

export function installKind(): InstallKind {
  if (isInstalledNow || runsInstalled()) return 'installed';
  if (deferred) return 'prompt';
  if (isAppleMobile(navigator.userAgent, navigator.maxTouchPoints)) return 'ios';
  return 'none';
}

export const installAsk = (): InstallAsk => ask;

/** "Entendido" or "Ahora no" after an answer: the card stops telling what happened. */
export function resetInstallAsk(): void {
  setAsk('idle');
}

/** Whether the app has something to offer: the browser's dialog or the Share steps. */
export const canOfferInstall = (kind: InstallKind): boolean => kind === 'prompt' || kind === 'ios';

/** A card stays while it offers, and while the dialog it opened is open or was just answered. */
export const canShowInstallCard = (kind: InstallKind, current: InstallAsk): boolean =>
  canOfferInstall(kind) || current !== 'idle';

/**
 * The public pages (PLAN §11, 2026-12-30) offer only the browser's own dialog: the iPhone steps
 * stay where someone looks for them ("Tu cuenta", the driver's home), not on a visitor's way.
 */
export const canOfferPublicInstall = (kind: InstallKind): boolean => kind === 'prompt';

/** The header button tells no outcome: it stays while the dialog is open, then follows the offer. */
export const canShowHeaderInstall = (kind: InstallKind, current: InstallAsk): boolean =>
  canOfferPublicInstall(kind) || (current === 'asking' && kind !== 'installed');

/**
 * The card of the home: the same offer, kept while its dialog is open or was just answered,
 * until "Ahora no" closes it for good on this device.
 */
export const canOfferHomeInstall = (
  kind: InstallKind,
  isDismissed: boolean,
  current: InstallAsk = 'idle',
): boolean => !isDismissed && (canOfferPublicInstall(kind) || current !== 'idle');

/** Opens the browser's own install dialog. Resolves true when the person accepted. */
export async function promptInstall(): Promise<boolean> {
  const event = deferred;
  if (!event) return false;
  // The event works once: after this the browser fires a new one if the page still qualifies.
  deferred = null;
  setAsk('asking');
  try {
    await event.prompt();
    const { outcome } = await event.userChoice;
    setAsk(outcome === 'accepted' ? 'accepted' : 'dismissed');
    return outcome === 'accepted';
  } catch {
    setAsk('dismissed');
    return false;
  }
}

export function isInstallHintDismissed(): boolean {
  try {
    return localStorage.getItem(DISMISSED_KEY) === DISMISSED;
  } catch {
    return false;
  }
}

/**
 * "Ahora no": a card that offered it on its own (the driver's home, the public home) does not
 * come back on this device.
 */
export function dismissInstallHint(): void {
  try {
    localStorage.setItem(DISMISSED_KEY, DISMISSED);
  } catch {
    // Blocked storage: it shows again next visit, the person can close it again.
  }
  notify();
}
