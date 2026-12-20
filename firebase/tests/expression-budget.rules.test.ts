// How far each heavy write is from the limit of 1 000 expressions per document (PLAN §11,
// 2026-12-20). The rules are loaded with an extra `match` in front that spends RESERVE expressions
// on every document and allows nothing: a write that still passes has at least that much left. A
// rule that grows past its reserve fails here, long before a person sees a valid change refused.
//
// Reading a refusal of the emulator: "maximum of 1000 expressions…" also appears when the limit has
// nothing to do with it. The emulator first evaluates the rules before reading the stored
// documents, where every branch is open, and adds what that pass said to any later refusal. Weigh
// the write here before blaming the limit.
import { readFileSync } from 'node:fs';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { EMULATOR_HOST, emulatorPorts } from '../../scripts/lane-ports.mjs';
import { seedProfile, seedWorld, WORLD } from './helpers';
import {
  type HeavyWrite,
  INVITATION_WRITES,
  ORDER_WRITES,
  SETTLEMENT_WRITES,
  SHIFT_WRITES,
} from './heavy-writes';
import { seedCatalog, seedDrivers } from './order-helpers';
import { seedFleet } from './shift-helpers';

const LIMIT = 1000;
const RULES_FILE = process.env.RULES_FILE ?? 'firebase/firestore.rules';
const PROJECT_PREFIX = process.env.RULES_PROJECT_PREFIX ?? 'demo-glpweb';
const DOCUMENTS_BLOCK = 'match /databases/{database}/documents {';

/** The list of `[true, …] == null` costs one per element, one for itself, `null` and `==`. */
const COMPARISON_COST = 3;

/** The rules, spending `reserve` expressions on every written document before anything else. */
function rulesWithReserve(reserve: number): string {
  const rules = readFileSync(RULES_FILE, 'utf8');
  const spent = Array.from({ length: reserve - COMPARISON_COST }, () => 'true').join(',');
  const padded = rules.replace(
    DOCUMENTS_BLOCK,
    `${DOCUMENTS_BLOCK} match /{reserved=**} { allow write: if [${spent}] == null; }`,
  );
  expect(padded).not.toBe(rules);
  return padded;
}

function envWithReserve(reserve: number, name: string): Promise<RulesTestEnvironment> {
  return initializeTestEnvironment({
    projectId: `${PROJECT_PREFIX}-budget-${name}`,
    firestore: {
      rules: rulesWithReserve(reserve),
      host: EMULATOR_HOST,
      port: emulatorPorts().firestore,
    },
  });
}

async function seedBudgetWorld(env: RulesTestEnvironment): Promise<void> {
  await env.clearFirestore();
  await seedWorld(env);
  await seedProfile(env, 'customer-2');
  await seedCatalog(env, WORLD.a.d);
  await seedDrivers(env);
  await seedFleet(env);
}

/** Every write of `writes` passes with `reserve` expressions less to spend. */
function keepsReserve(title: string, name: string, reserve: number, writes: HeavyWrite[]) {
  describe(`${title} keep ${reserve} of the ${LIMIT} expressions free`, () => {
    let env: RulesTestEnvironment;
    beforeAll(async () => {
      env = await envWithReserve(reserve, name);
    });
    afterAll(async () => {
      await env.cleanup();
    });
    beforeEach(async () => {
      await seedBudgetWorld(env);
    });
    it.each(writes.map((write) => [write.name, write] as const))('%s', async (_name, write) => {
      await assertSucceeds(write.send(env));
    });
  });
}

// Measured 2026-12-20, the heaviest of each: 781, 917, 952 and 437 expressions.
keepsReserve('the writes of the shift', 'shift', 200, SHIFT_WRITES);
keepsReserve('the settlements', 'settlement', 75, SETTLEMENT_WRITES);
keepsReserve('the writes of the order', 'order', 40, ORDER_WRITES);
keepsReserve('the invitations', 'invitation', 250, INVITATION_WRITES);

describe('the scale itself', () => {
  it('refuses any write once the reserve is the whole limit', async () => {
    const env = await envWithReserve(LIMIT, 'scale');
    await seedBudgetWorld(env);
    const resume = SHIFT_WRITES.find(({ name }) => name.startsWith('resume'));
    expect(resume).toBeDefined();
    await assertFails(resume!.send(env));
    await env.cleanup();
  });
});
