// The one place that makes the device sound and vibrate (PLAN 7.4), only with the app in sight.
// The sound is drawn with Web Audio: no file, no licence. It is never the only notice: whoever
// calls this shows the same on the screen. Every refusal of the browser is silent on purpose.

/** Two short rising notes, which carry over the noise of a street better than one long one. */
const NOTES = [
  { hz: 880, atSeconds: 0 },
  { hz: 1320, atSeconds: 0.16 },
] as const;
const NOTE_SECONDS = 0.15;
const PEAK_GAIN = 0.5;
/** Exponential ramps cannot reach zero. */
const SILENCE_GAIN = 0.0001;
const ATTACK_SECONDS = 0.01;
const VIBRATION_PATTERN_MS = [200, 100, 200];
/** Several things learnt at once (coming back to the tab) are one notice, not a burst. */
const MIN_GAP_MS = 3_000;
/** A sound the browser only lets out this late no longer tells anything. */
const TOO_LATE_MS = 1_000;

/** What browsers take as a touch that allows sound (`pointerdown` does not count on a phone). */
const UNLOCKING_EVENTS = ['click', 'touchend', 'keydown'] as const;

let audio: AudioContext | null = null;
/** The browser let the sound start: from then on it may start again without a touch. */
let isUnlocked = false;
let ringing = 0;
let lastSignalMs = Number.NEGATIVE_INFINITY;

/** Starts the sound; false when the browser took too long (it was waiting for a touch). */
async function wake(context: AudioContext): Promise<boolean> {
  const askedMs = performance.now();
  // iPhone interrupts the sound on leaving the app: if this never resolves, the next touch
  // finds it locked and unlocks it again.
  isUnlocked = false;
  await context.resume();
  isUnlocked = true;
  return performance.now() - askedMs < TOO_LATE_MS;
}

/** Awake and silent it would keep the audio of the phone on for the whole shift. */
async function rest(context: AudioContext): Promise<void> {
  if (ringing === 0) await context.suspend();
}

function playNotes(context: AudioContext): void {
  for (const { hz, atSeconds } of NOTES) {
    const startsAt = context.currentTime + atSeconds;
    const endsAt = startsAt + NOTE_SECONDS;
    const note = context.createOscillator();
    const volume = context.createGain();
    note.type = 'triangle';
    note.frequency.value = hz;
    volume.gain.setValueAtTime(SILENCE_GAIN, startsAt);
    volume.gain.exponentialRampToValueAtTime(PEAK_GAIN, startsAt + ATTACK_SECONDS);
    volume.gain.exponentialRampToValueAtTime(SILENCE_GAIN, endsAt);
    note.connect(volume).connect(context.destination);
    ringing += 1;
    note.onended = () => {
      ringing -= 1;
      rest(context).catch(() => {});
    };
    note.start(startsAt);
    note.stop(endsAt);
  }
}

async function ring(): Promise<void> {
  if (!audio) return;
  if (await wake(audio)) playNotes(audio);
  else await rest(audio);
}

async function unlock(): Promise<void> {
  if (isUnlocked || typeof AudioContext === 'undefined') return;
  audio ??= new AudioContext();
  await wake(audio);
  await rest(audio);
}

const onTouch = () => void unlock().catch(() => {});

/**
 * Gets the sound ready: browsers allow none until the person touches the page, so the first
 * touch unlocks it. May be called any number of times (the same listener is added once).
 */
export function armSound(): void {
  for (const event of UNLOCKING_EVENTS) {
    document.addEventListener(event, onTouch, { capture: true, passive: true });
  }
  // Opened by a touch on another screen: that one already counts where the browser says so.
  if (navigator.userActivation?.hasBeenActive) onTouch();
}

function vibrate(): void {
  // Before any touch it would only write a warning in the console. iPhone has no vibration.
  if (navigator.userActivation?.hasBeenActive === false) return;
  try {
    navigator.vibrate?.(VIBRATION_PATTERN_MS);
  } catch {
    // A browser that refuses to vibrate is no reason to fail.
  }
}

/** Sounds and vibrates once, if the app is in sight and it did not just do it. */
export function signalAttention(): void {
  if (document.visibilityState !== 'visible') return;
  const nowMs = performance.now();
  if (nowMs - lastSignalMs < MIN_GAP_MS) return;
  lastSignalMs = nowMs;
  vibrate();
  ring().catch(() => {});
}
