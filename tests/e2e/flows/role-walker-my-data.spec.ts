// role-walker
// "Descargar mis datos" (PLAN 10.2b-a) for a customer who has ordered many times from the same
// distributor, which is what a household that buys gas looks like after a year or two.
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import {
  createTestAccount,
  deleteDocument,
  readDocument,
  uniqueAutoId,
  uniqueTag,
  writeDocument,
} from '../support/emulator-admin';
import { signInAs } from '../support/sign-in';
import { dismissStorageNotice } from '../support/storage-notice';

/** The first count the walk found failing: with 20 the file is saved, with 21 it is not. */
const ORDERS = 21;
const SHOP = 'distributors/seed-dist-b';
const SEEDED_ORDER = 'SeedOrderB0000000001';

test('a customer with 21 orders in one distributor can download their data', async ({
  page,
}, testInfo) => {
  test.fail(
    true,
    'CRITICAL (role-walker 2026-12-29): the rules refuse the query of orderContacts with more ' +
      'than 20 ids ("evaluation error"), so the download fails for good with a generic message',
  );
  test.setTimeout(90_000);
  const account = await createTestAccount(uniqueTag(testInfo));
  const order = await readDocument(`${SHOP}/orders/${SEEDED_ORDER}`);
  const contact = await readDocument(`${SHOP}/orderContacts/${SEEDED_ORDER}`);
  const ids = Array.from({ length: ORDERS }, () => uniqueAutoId('walk'));
  const written: string[] = [];
  const write = async (path: string, data: Record<string, unknown>) => {
    written.push(path);
    await writeDocument(path, data);
  };
  try {
    for (const [index, id] of ids.entries()) {
      const at = new Date(Date.now() - (index + 1) * 60_000);
      const own = { customerUid: account.uid, createdAt: at };
      await write(`${SHOP}/orders/${id}`, {
        ...order,
        ...own,
        status: 'cancelled',
        createdBy: account.uid,
        updatedAt: at,
        cancelledAt: at,
      });
      await write(`${SHOP}/orderContacts/${id}`, { ...contact, ...own });
    }

    await dismissStorageNotice(page);
    await signInAs(page, account, '/inicio');
    await page.goto('/cuenta');
    const saved = page.waitForEvent('download', { timeout: 15_000 });
    await page.getByRole('button', { name: 'Descargar mis datos' }).click();
    const file = JSON.parse(readFileSync(await (await saved).path(), 'utf8')) as {
      orders: unknown[];
    };
    expect(file.orders).toHaveLength(ORDERS);
  } finally {
    await Promise.all(written.map((path) => deleteDocument(path)));
  }
});
