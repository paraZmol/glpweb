// Mutation test of firebase/database.rules.json (PLAN 6.1): breaks one condition at a time and
// checks that some Realtime Database rules test notices. The twin of scripts/mutate-rules.mjs,
// which does the same for Firestore; same use:
//
//   npm run test:mutation:database                  every mutant (a few minutes)
//   MUTANTS=R01,R07 npm run test:mutation:database  only those
//   MUTATION_WORKERS=2 …                            fewer copies in parallel (3 by default)
//
// It never touches firebase/database.rules.json: each worker tests a broken copy in the temp
// folder (DATABASE_RULES_FILE) inside emulator projects of its own (RULES_PROJECT_PREFIX); see
// firebase/tests/realtime-helpers.ts. Only the test files that take their rules from there run.
// Exits with 1 when a mutant survives or no longer applies (the rule it breaks was rewritten).
import { spawn } from 'node:child_process';
import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const RULES = 'firebase/database.rules.json';
const TESTS_DIR = 'firebase/tests';
const DEFAULT_WORKERS = 3;

const GOOGLE =
  "auth != null && auth.token.email_verified === true && auth.token.firebase.sign_in_provider === 'google.com'";
// Each tree validates the same fields at its own depth: the indentation tells them apart.
const AT_LOCATION = '\n              ';
const AT_TRACKING = '\n            ';

/** [id, what the broken rule would allow, text to find (exactly once), replacement]. */
const MUTANTS = [
  // /locations/{d}/{key}: read
  [
    'R01',
    'positions read with any session',
    `"${GOOGLE} && $d.matches(/^[A-Za-z0-9_-]{1,64}$/) && $key.matches(/^[A-Za-z0-9]{20}$/)",`,
    '"auth != null && $d.matches(/^[A-Za-z0-9_-]{1,64}$/) && $key.matches(/^[A-Za-z0-9]{20}$/)",',
  ],
  [
    'R02',
    'positions read under a key of any shape',
    ' && $key.matches(/^[A-Za-z0-9]{20}$/)",\n          "$uid"',
    '",\n          "$uid"',
  ],
  [
    'R03',
    'the keys of a distributor listed',
    '"$d": {\n',
    '"$d": {\n        ".read": "auth != null",\n',
  ],
  // /locations/{d}/{key}: nobody clears a whole key (§11 2026-12-16)
  [
    'R04',
    'a whole key cleared by whoever holds it',
    '"$key": {\n          ".read"',
    `"$key": {\n          ".write": "${GOOGLE} && !newData.exists()",\n          ".read"`,
  ],
  // /locations/{d}/{key}/{uid}: write
  [
    'R05',
    'an entry written with any session',
    `".write": "${GOOGLE} && $d.matches`,
    '".write": "auth != null && $d.matches',
  ],
  [
    'R06',
    'an entry written by another account',
    '((auth.uid === $uid && (!newData.exists() || newData.parent().parent().parent().parent()',
    '((true && (!newData.exists() || newData.parent().parent().parent().parent()',
  ],
  [
    'R07',
    'an entry written without its pointer',
    " && (!newData.exists() || newData.parent().parent().parent().parent().child('publishers').child($uid).child('location').val() === $d + '/' + $key))",
    ')',
  ],
  [
    'R08',
    'an entry under another key than the pointer names',
    "child('location').val() === $d + '/' + $key)",
    "child('location').val().beginsWith($d + '/'))",
  ],
  [
    'R09',
    'a live entry of another account removed',
    "|| (!newData.exists() && ((data.child('online').val() === false && data.child('ts').val() < now - 120000) || data.child('ts').val() < now - 43200000)))",
    '|| !newData.exists())',
  ],
  [
    'R27',
    'a connected entry of another account removed before it is orphaned',
    "|| data.child('ts').val() < now - 43200000)))",
    "|| data.child('ts').val() < now)))",
  ],
  [
    'R28',
    'an entry of another account removed while online and fresh',
    "((data.child('online').val() === false && data.child('ts').val() < now - 120000)",
    "((data.child('online').val() !== null && data.child('ts').val() < now - 120000)",
  ],
  [
    'R29',
    'an entry of another account written, not removed',
    "|| (!newData.exists() && ((data.child('online')",
    "|| (((data.child('online')",
  ],
  // /locations/{d}/{key}/{uid}: shape
  [
    'R10',
    'a position without accuracy, state, online or time',
    "newData.hasChildren(['lat', 'lng', 'accuracy', 'state', 'online', 'ts'])",
    "newData.hasChildren(['lat', 'lng'])",
  ],
  [
    'R11',
    'a position moved without a new time, saying it is offline',
    "&& newData.child('lat').val() === data.child('lat').val() && newData.child('lng').val() === data.child('lng').val() && newData.child('accuracy').val() === data.child('accuracy').val() && newData.child('heading').val() === data.child('heading').val() && newData.child('speed').val() === data.child('speed').val() && newData.child('state')",
    "&& newData.child('lng').val() === data.child('lng').val() && newData.child('accuracy').val() === data.child('accuracy').val() && newData.child('heading').val() === data.child('heading').val() && newData.child('speed').val() === data.child('speed').val() && newData.child('state')",
  ],
  [
    'R12',
    'a heading changed without a new time',
    "newData.child('heading').val() === data.child('heading').val() && newData.child('speed').val() === data.child('speed').val() && newData.child('state')",
    "newData.child('speed').val() === data.child('speed').val() && newData.child('state')",
  ],
  [
    'R13',
    'a position said online without a new time',
    "'state', 'online', 'ts']) && (newData.child('ts').val() === now || (data.exists() && newData.child('online').val() === false && newData.child('ts')",
    "'state', 'online', 'ts']) && (newData.child('ts').val() === now || (data.exists() && newData.child('ts')",
  ],
  [
    'R14',
    'a state changed without a new time',
    " && newData.child('state').val() === data.child('state').val()))",
    '))',
  ],
  [
    'R15',
    'a latitude past the pole',
    `"lat": {${AT_LOCATION}".validate": "newData.isNumber() && newData.val() >= -90 && newData.val() <= 90"`,
    `"lat": {${AT_LOCATION}".validate": "newData.isNumber()"`,
  ],
  [
    'R16',
    'a longitude past the date line',
    `"lng": {${AT_LOCATION}".validate": "newData.isNumber() && newData.val() >= -180 && newData.val() <= 180"`,
    `"lng": {${AT_LOCATION}".validate": "newData.isNumber() && newData.val() >= -180"`,
  ],
  [
    'R17',
    'an accuracy worse than 50 m',
    `"accuracy": {${AT_LOCATION}".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 50"`,
    `"accuracy": {${AT_LOCATION}".validate": "newData.isNumber() && newData.val() >= 0"`,
  ],
  [
    'R18',
    'a heading of a full turn',
    `"heading": {${AT_LOCATION}".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() < 360"`,
    `"heading": {${AT_LOCATION}".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 360"`,
  ],
  [
    'R19',
    'a speed past 100 m/s',
    `"speed": {${AT_LOCATION}".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 100"`,
    `"speed": {${AT_LOCATION}".validate": "newData.isNumber() && newData.val() >= 0"`,
  ],
  [
    'R20',
    'any state',
    "\".validate\": \"newData.val() === 'free' || newData.val() === 'busy' || newData.val() === 'paused'\"",
    '".validate": "newData.isString() || newData.isNumber()"',
  ],
  [
    'R21',
    'online as anything',
    `"online": {${AT_LOCATION}".validate": "newData.isBoolean()"`,
    `"online": {${AT_LOCATION}".validate": true`,
  ],
  [
    'R22',
    'a time chosen by the device',
    `"ts": {${AT_LOCATION}".validate": "newData.val() === now &&`,
    `"ts": {${AT_LOCATION}".validate": "newData.isNumber() &&`,
  ],
  [
    'R23',
    'two positions within 2 s',
    `"ts": {${AT_LOCATION}".validate": "newData.val() === now && (!data.exists() || newData.val() >= data.val() + 2000)"`,
    `"ts": {${AT_LOCATION}".validate": "newData.val() === now"`,
  ],
  [
    'R24',
    'a field more in a position',
    `"$other": {${AT_LOCATION}".validate": false`,
    `"$other": {${AT_LOCATION}".validate": true`,
  ],
  [
    'R25',
    'a priority on a position (junk stored and sent beside it)',
    "data.child('state').val())) && newData.getPriority() === null && newData.child('lat')",
    "data.child('state').val())) && newData.child('lat')",
  ],
  [
    'R26',
    'a priority on a field of a position',
    "newData.child('state').getPriority() === null && ",
    '',
  ],
  // /orderTracking/{key}/{uid}
  [
    'R30',
    'a tracking read with any session',
    `".read": "${GOOGLE} && $key.matches(/^[A-Za-z0-9]{20}$/)",\n          ".write"`,
    '".read": "auth != null && $key.matches(/^[A-Za-z0-9]{20}$/)",\n          ".write"',
  ],
  [
    'R31',
    'a tracking read under a key of any shape',
    `".read": "${GOOGLE} && $key.matches(/^[A-Za-z0-9]{20}$/)",\n          ".write"`,
    `".read": "${GOOGLE}",\n          ".write"`,
  ],
  [
    'R32',
    'the trackings listed',
    '"orderTracking": {\n',
    '"orderTracking": {\n      ".read": "auth != null",\n',
  ],
  [
    'R33',
    'every entry of a key read at once',
    '"orderTracking": {\n      "$key": {\n',
    '"orderTracking": {\n      "$key": {\n        ".read": "auth != null",\n',
  ],
  [
    'R34',
    'a tracking written without its pointer',
    " && (!newData.exists() || newData.parent().parent().parent().child('publishers').child($uid).child('tracking').val() === $key))",
    ')',
  ],
  [
    'R35',
    'a tracking written with any session',
    `".write": "${GOOGLE} && $key.matches(/^[A-Za-z0-9]{20}$/) && ((`,
    '".write": "$key.matches(/^[A-Za-z0-9]{20}$/) && ((',
  ],
  [
    'R36',
    'the tracking entry of another driver written (taken over)',
    "&& ((auth.uid === $uid && (!newData.exists() || newData.parent().parent().parent().child('publishers')",
    "&& ((true && (!newData.exists() || newData.parent().parent().parent().child('publishers')",
  ],
  [
    'R37',
    'a tracking moved without a new time',
    "&& newData.child('lat').val() === data.child('lat').val() && newData.child('lng').val() === data.child('lng').val() && newData.child('accuracy').val() === data.child('accuracy').val() && newData.child('heading').val() === data.child('heading').val() && newData.child('speed').val() === data.child('speed').val()))",
    "&& newData.child('lat').val() === data.child('lat').val()))",
  ],
  [
    'R38',
    'a tracking with a latitude past the pole',
    `"lat": {${AT_TRACKING}".validate": "newData.isNumber() && newData.val() >= -90 && newData.val() <= 90"`,
    `"lat": {${AT_TRACKING}".validate": "newData.isNumber()"`,
  ],
  [
    'R39',
    'a tracking with a time chosen by the device',
    `"ts": {${AT_TRACKING}".validate": "newData.val() === now &&`,
    `"ts": {${AT_TRACKING}".validate": "newData.isNumber() &&`,
  ],
  [
    'R40',
    'two trackings within 2 s',
    `"ts": {${AT_TRACKING}".validate": "newData.val() === now && (!data.exists() || newData.val() >= data.val() + 2000)"`,
    `"ts": {${AT_TRACKING}".validate": "newData.val() === now"`,
  ],
  [
    'R41',
    'a field more in a tracking (a state, a driver, a phone)',
    `"$other": {${AT_TRACKING}".validate": false\n          }\n        }\n      }\n    },\n    "publishers"`,
    `"$other": {${AT_TRACKING}".validate": true\n          }\n        }\n      }\n    },\n    "publishers"`,
  ],
  [
    'R42',
    'a tracking with an accuracy worse than 50 m',
    `"accuracy": {${AT_TRACKING}".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 50"`,
    `"accuracy": {${AT_TRACKING}".validate": "newData.isNumber()"`,
  ],
  [
    'R43',
    'a priority on a tracking',
    "data.child('speed').val())) && newData.getPriority() === null && newData.child('lat')",
    "data.child('speed').val())) && newData.child('lat')",
  ],
  [
    'R44',
    'a priority on a field of a tracking',
    `newData.child('speed').getPriority() === null && newData.child('online').getPriority() === null && newData.child('ts').getPriority() === null",\n          "lat"`,
    `newData.child('online').getPriority() === null && newData.child('ts').getPriority() === null",\n          "lat"`,
  ],
  [
    'R47',
    'a tracking said online without a new time',
    "'accuracy', 'online', 'ts']) && (newData.child('ts').val() === now || (data.exists() && newData.child('online').val() === false && newData.child('ts')",
    "'accuracy', 'online', 'ts']) && (newData.child('ts').val() === now || (data.exists() && newData.child('ts')",
  ],
  [
    'R45',
    'a live tracking of another driver removed',
    "|| (!newData.exists() && data.child('ts').val() < now - 43200000))",
    '|| !newData.exists())',
  ],
  [
    'R46',
    'a tracking of another driver removed before it is orphaned',
    "!newData.exists() && data.child('ts').val() < now - 43200000))\"",
    "!newData.exists() && data.child('ts').val() < now))\"",
  ],
  // /publishers/{uid}
  [
    'R50',
    'a pointer read by anyone',
    `".read": "${GOOGLE} && auth.uid === $uid",`,
    `".read": "${GOOGLE}",`,
  ],
  [
    'R51',
    'a second live position: the pointer moves while its entry stands',
    "|| !newData.parent().parent().parent().child('locations').child(data.val()).child($uid).exists())",
    '|| true)',
  ],
  [
    'R52',
    'the position pointer of another account',
    "'google.com' && auth.uid === $uid && (!data.exists() || newData.val() === data.val() || !newData.parent().parent().parent().child('locations')",
    "'google.com' && (!data.exists() || newData.val() === data.val() || !newData.parent().parent().parent().child('locations')",
  ],
  [
    'R53',
    'a second live tracking: the pointer moves while its own tracking stands',
    "|| !newData.parent().parent().parent().child('orderTracking').child(data.val()).child($uid).exists())",
    '|| true)',
  ],
  [
    'R54',
    'a position pointer of any shape',
    'newData.val().matches(/^[A-Za-z0-9_-]{1,64}\\\\/[A-Za-z0-9]{20}$/)',
    'true',
  ],
  [
    'R55',
    'a tracking pointer of any shape',
    '"newData.isString() && newData.val().matches(/^[A-Za-z0-9]{20}$/) && newData.getPriority() === null"',
    '"newData.isString() && newData.getPriority() === null"',
  ],
  [
    'R56',
    'the tracking pointer of another account',
    "'google.com' && auth.uid === $uid && (!data.exists() || newData.val() === data.val() || !newData.parent().parent().parent().child('orderTracking')",
    "'google.com' && (!data.exists() || newData.val() === data.val() || !newData.parent().parent().parent().child('orderTracking')",
  ],
  [
    'R57',
    'a priority on the position pointer',
    '{1,64}\\\\/[A-Za-z0-9]{20}$/) && newData.getPriority() === null"',
    '{1,64}\\\\/[A-Za-z0-9]{20}$/)"',
  ],
  [
    'R58',
    'a priority on the tracking pointer',
    '"newData.isString() && newData.val().matches(/^[A-Za-z0-9]{20}$/) && newData.getPriority() === null"',
    '"newData.isString() && newData.val().matches(/^[A-Za-z0-9]{20}$/)"',
  ],
  [
    'R59',
    'an entry of another account removed as soon as it disconnects (onDisconnect armed against it)',
    "(data.child('online').val() === false && data.child('ts').val() < now - 120000)",
    "data.child('online').val() === false",
  ],
  [
    'R60',
    'an entry of another account removed when offline or merely 2 min old',
    "(data.child('online').val() === false && data.child('ts').val() < now - 120000)",
    "(data.child('online').val() === false || data.child('ts').val() < now - 120000)",
  ],
  [
    'R61',
    'an entry of another account removed when offline for a few seconds',
    "data.child('ts').val() < now - 120000)",
    "data.child('ts').val() < now - 1000)",
  ],
];

/** Mutants no test can tell apart from the real rules, with the reason. */
const EQUIVALENT = {
  R22:
    "the position's own .validate already demands ts === now, or the stored ts untouched in the " +
    'offline branch, which the 2 s gap on ts refuses whenever ts itself is written',
  R39:
    "the tracking's own .validate already demands ts === now, or the stored ts untouched in the " +
    'offline branch, which the 2 s gap on ts refuses whenever ts itself is written',
};

const ANSI = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g');
const occurrences = (text, part) => text.split(part).length - 1;

function testFiles() {
  return readdirSync(TESTS_DIR)
    .filter((name) => name.endsWith('.rules.test.ts'))
    .filter((name) =>
      readFileSync(join(TESTS_DIR, name), 'utf8').includes("from './realtime-helpers'"),
    )
    .map((name) => `${TESTS_DIR}/${name}`);
}

function runTests(env) {
  return new Promise((resolve) => {
    const command = `npx vitest run --config vitest.rules.config.ts --bail 1 ${testFiles().join(' ')}`;
    const child = spawn(command, { shell: true, windowsHide: true, env });
    let output = '';
    child.stdout.on('data', (chunk) => (output += chunk));
    child.stderr.on('data', (chunk) => (output += chunk));
    child.on('error', () => resolve({ status: 1, output }));
    child.on('exit', (status) =>
      resolve({ status: status ?? 1, output: output.replace(ANSI, '') }),
    );
  });
}

async function judge([id, description, search, replacement], original, worker) {
  const copy = join(tmpdir(), `glpweb-database-mutant-${process.pid}-${worker}.json`);
  writeFileSync(
    copy,
    original.replace(search, () => replacement),
  );
  const started = Date.now();
  const env = {
    ...process.env,
    DATABASE_RULES_FILE: copy,
    RULES_PROJECT_PREFIX: `demo-glpweb-dm${worker}`,
  };
  const { status, output } = await runTests(env);
  rmSync(copy, { force: true });
  const ran = /Tests\s+.*\d+ (passed|failed)/.test(output);
  const compileError = /Failed to (update|load)[^\n]*rules[^\n]*|Parse error[^\n]*/i.exec(output);
  let outcome = status === 0 ? 'SURVIVED' : 'killed';
  if (!ran || (compileError && status !== 0 && !/FAIL\s+/.test(output))) outcome = 'BROKEN';
  if (outcome === 'BROKEN' && process.env.MUTATION_DUMP) {
    writeFileSync(join(process.env.MUTATION_DUMP, `${id}.txt`), output);
  }
  return {
    id,
    description,
    outcome,
    by: /FAIL\s+(.+)/.exec(output)?.[1]?.trim() ?? compileError?.[0] ?? null,
    seconds: Math.round((Date.now() - started) / 1000),
  };
}

async function main() {
  const original = readFileSync(RULES, 'utf8');
  const stale = MUTANTS.filter(([, , search]) => occurrences(original, search) !== 1);
  for (const [id, , search] of stale) {
    process.stderr.write(`${id}: its text occurs ${occurrences(original, search)} times\n`);
  }
  if (stale.length > 0) process.exit(1);
  const ids = MUTANTS.map(([id]) => id);
  const repeated = ids.filter((id, index) => ids.indexOf(id) !== index);
  if (repeated.length > 0) {
    process.stderr.write(`Mutant ids used twice: ${repeated.join(', ')}\n`);
    process.exit(1);
  }
  // A mutant only counts as killed if the same tests pass on the real rules first.
  const baseline = await judge(['R00', 'the rules as they are', '', ''], original, 0);
  if (baseline.outcome !== 'SURVIVED') {
    process.stderr.write(`The tests fail on the unmutated rules: ${baseline.by}\n`);
    process.exit(1);
  }
  const wanted = process.env.MUTANTS ? process.env.MUTANTS.split(',') : null;
  const queue = MUTANTS.filter(([id]) => wanted === null || wanted.includes(id));
  const workers = Number(process.env.MUTATION_WORKERS ?? DEFAULT_WORKERS);
  const results = [];
  await Promise.all(
    Array.from({ length: workers }, async (_, worker) => {
      for (let mutant = queue.shift(); mutant; mutant = queue.shift()) {
        const result = await judge(mutant, original, worker);
        results.push(result);
        const by = result.outcome === 'killed' ? `  ← ${result.by}` : '';
        process.stdout.write(
          `${result.id} ${result.outcome} (${result.seconds}s) ${result.description}${by}\n`,
        );
      }
    }),
  );
  const survivors = results.filter(
    ({ id, outcome }) => outcome === 'SURVIVED' && !(id in EQUIVALENT),
  );
  const broken = results.filter(({ outcome }) => outcome === 'BROKEN');
  const killed = results.filter(({ outcome }) => outcome === 'killed');
  process.stdout.write(
    `\nMutants: ${results.length} · killed ${killed.length} · survived ${survivors.length}` +
      ` · equivalent ${results.length - killed.length - survivors.length - broken.length}` +
      ` · broken ${broken.length}\n`,
  );
  for (const { id, description } of survivors)
    process.stdout.write(`SURVIVED ${id}: ${description}\n`);
  for (const { id, by } of broken)
    process.stdout.write(`BROKEN ${id}: ${by ?? 'the tests did not run'}\n`);
  process.exit(survivors.length + broken.length > 0 ? 1 : 0);
}

await main();
