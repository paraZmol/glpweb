// Admin shortcuts for repository tests that need more orders than the seed has (PLAN 10.2b-a).
// Emulators only: they write with the rules off.
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { deleteDoc, doc, getDoc, setDoc, Timestamp } from 'firebase/firestore';
import { EMULATOR_HOST, EMULATOR_PROJECT_ID, emulatorPorts } from '../../scripts/lane-ports.mjs';
import { SEED_DISTRIBUTORS, SEED_ORDER_IDS } from '../seed/data';

const A = SEED_DISTRIBUTORS.a;
/** Ids of extra cancelled orders of the customer in A: automatic-looking, 20 characters. */
const extraIds = (count: number) =>
  Array.from({ length: count }, (_, i) => `Extra${String(i).padStart(15, '0')}`);

/**
 * Copies the seeded delivered order of the customer in A (and its contact) as `count` more
 * cancelled orders, a minute apart, with the rules off. Returns their ids.
 */
export async function copySeededOrder(count: number, now: Date): Promise<string[]> {
  const env = await initializeTestEnvironment({
    projectId: EMULATOR_PROJECT_ID,
    firestore: { host: EMULATOR_HOST, port: emulatorPorts().firestore },
  });
  const ids = extraIds(count);
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    const base = `distributors/${A.id}`;
    const order = (await getDoc(doc(db, `${base}/orders/${SEED_ORDER_IDS.deliveredA}`))).data();
    const contact = (
      await getDoc(doc(db, `${base}/orderContacts/${SEED_ORDER_IDS.deliveredA}`))
    ).data();
    for (const [index, id] of ids.entries()) {
      const at = Timestamp.fromMillis(now.getTime() - (index + 1) * 60_000);
      await setDoc(doc(db, `${base}/orders/${id}`), {
        ...order,
        status: 'cancelled',
        createdAt: at,
      });
      await setDoc(doc(db, `${base}/orderContacts/${id}`), { ...contact, createdAt: at });
    }
  });
  await env.cleanup();
  return ids;
}

/** Deletes the contact of an order with the rules off (only the account scripts do that). */
export async function deleteOrderContact(d: string, orderId: string): Promise<void> {
  const env = await initializeTestEnvironment({
    projectId: EMULATOR_PROJECT_ID,
    firestore: { host: EMULATOR_HOST, port: emulatorPorts().firestore },
  });
  await env.withSecurityRulesDisabled((context) =>
    deleteDoc(doc(context.firestore(), `distributors/${d}/orderContacts/${orderId}`)),
  );
  await env.cleanup();
}
