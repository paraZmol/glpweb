// The one console error the flows forgive (support/console-errors.ts), and its neighbours, which
// still count. Every answer here is faked in the browser: no emulator is asked anything.
import { expect, test } from '@playwright/test';
import { EMULATOR_HOST, emulatorPorts } from '../../scripts/lane-ports.mjs';
import { collectConsoleErrors } from './support/console-errors';

const EMULATOR = `http://${EMULATOR_HOST}:${emulatorPorts().firestore}`;
const CHANNEL = '/google.firestore.v1.Firestore';
const LISTEN = `${EMULATOR}${CHANNEL}/Listen/channel`;

const CASES = [
  {
    what: 'a closed Listen session of the emulator',
    url: `${LISTEN}?SID=a`,
    status: 400,
    count: 0,
  },
  { what: 'a Listen request without a session', url: `${LISTEN}?RID=1`, status: 400, count: 1 },
  { what: 'another status on that session', url: `${LISTEN}?SID=a`, status: 403, count: 1 },
  {
    what: 'the Write channel',
    url: `${EMULATOR}${CHANNEL}/Write/channel?SID=a`,
    status: 400,
    count: 1,
  },
  {
    what: 'the same path on another server',
    url: `http://${EMULATOR_HOST}:1${CHANNEL}/Listen/channel?SID=a`,
    status: 400,
    count: 1,
  },
];

for (const { what, url, status, count } of CASES) {
  test(`${what} (${status}) counts ${count} console errors`, async ({ page }) => {
    const errors: string[] = [];
    await page.route('**/*', (route) =>
      route.request().resourceType() === 'document'
        ? route.fulfill({ contentType: 'text/html', body: '<title>noise</title>' })
        : route.fulfill({ status, body: '' }),
    );
    await page.goto(`${EMULATOR}/noise`);
    collectConsoleErrors(page, errors);
    const logged = page.waitForEvent('console', (message) => message.type() === 'error');
    await page.evaluate((target) => fetch(target, { mode: 'no-cors' }), url);
    await logged;
    expect(errors).toHaveLength(count);
  });
}
