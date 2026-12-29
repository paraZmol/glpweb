// The console errors a flow counts against a page (testing-strategy §7: none).
import type { ConsoleMessage, Page } from '@playwright/test';
import { EMULATOR_HOST, emulatorPorts } from '../../../scripts/lane-ports.mjs';

const BAD_REQUEST =
  /^Failed to load resource: the server responded with a status of 400 \([^)]*\)$/;
const LISTEN_CHANNEL = '/google.firestore.v1.Firestore/Listen/channel';

/**
 * Chromium logs a 400 when the Firestore emulator closes a streaming session the SDK is still
 * using (WebChannel, `Listen/channel?…SID=…`); the SDK opens a new one and nothing is lost. It
 * says nothing about the app. Only that: this status, on that channel of the emulator of this
 * lane, of a session already open. The address is the one Chromium gives the message.
 */
function isClosedListenSession(message: ConsoleMessage): boolean {
  if (!BAD_REQUEST.test(message.text())) return false;
  const address = URL.parse(message.location().url);
  return (
    address?.host === `${EMULATOR_HOST}:${emulatorPorts().firestore}` &&
    address.pathname === LISTEN_CHANNEL &&
    address.searchParams.has('SID')
  );
}

/** Writes into `errors` each console error of `page`, from now on. */
export function collectConsoleErrors(page: Page, errors: string[]): void {
  page.on('console', (message) => {
    if (message.type() !== 'error' || isClosedListenSession(message)) return;
    errors.push(message.text());
  });
}
