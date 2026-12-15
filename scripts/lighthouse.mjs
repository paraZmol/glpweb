// Lighthouse on a phone (testing-strategy §7): performance >= 85 and accessibility >= 95 on the
// public pages. Run it through the lane's emulators so the build reads seeded data and nothing
// touches the real project:
//   E2E_LANE=1 npm run perf:lighthouse
// It builds into dist-e2e-<lane> (never dist/), serves it on the lane's preview port, measures
// each page with Lighthouse's mobile defaults (slow 4G and a 4x slower CPU, simulated) in a
// headless Chromium, writes the reports to lighthouse-<lane>/ (ignored by git) and fails when a
// page is under budget. Lighthouse sends nothing anywhere: error reporting stays off.
import { spawn, execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import lighthouse from 'lighthouse';
import { currentLane, lanePorts } from './lane-ports.mjs';

const BUDGET = { performance: 0.85, accessibility: 0.95 };
const PAGES = ['/', '/para-distribuidoras', '/d/gas-demo-norte'];

const lane = currentLane();
const { preview: port } = lanePorts(lane);
const outDir = `dist-e2e-${lane}`;
const reportDir = `lighthouse-${lane}`;
const base = `http://127.0.0.1:${port}`;

execSync(`npx vite build --outDir ${outDir} --emptyOutDir`, {
  stdio: 'inherit',
  env: { ...process.env, VITE_USE_EMULATORS: 'true', VITE_ORDERS_OPEN: 'true' },
});
const server = spawn(
  'npx',
  [
    'vite',
    'preview',
    '--outDir',
    outDir,
    '--port',
    String(port),
    '--strictPort',
    '--host',
    '127.0.0.1',
  ],
  { stdio: 'ignore', shell: true, windowsHide: true },
);

async function waitForServer() {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      if ((await fetch(base)).ok) return;
    } catch {
      // not listening yet
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`The preview server did not answer on ${base}`);
}

const debuggingPort = 9300 + lane;
let failed = false;
let browser;
try {
  await waitForServer();
  browser = await chromium.launch({ args: [`--remote-debugging-port=${debuggingPort}`] });
  mkdirSync(reportDir, { recursive: true });
  for (const path of PAGES) {
    const result = await lighthouse(`${base}${path}`, {
      port: debuggingPort,
      output: 'html',
      logLevel: 'error',
      onlyCategories: ['performance', 'accessibility'],
    });
    const { categories, audits } = result.lhr;
    const name = path === '/' ? 'portada' : path.replaceAll('/', '_').replace(/^_/, '');
    writeFileSync(`${reportDir}/${name}.html`, result.report);
    const scores = Object.fromEntries(
      Object.keys(BUDGET).map((key) => [key, categories[key].score ?? 0]),
    );
    const under = Object.entries(BUDGET).filter(([key, min]) => scores[key] < min);
    if (under.length > 0) failed = true;
    process.stdout.write(
      `${under.length ? 'UNDER' : 'OK   '} ${path}  performance ${Math.round(scores.performance * 100)}` +
        `  accessibility ${Math.round(scores.accessibility * 100)}` +
        `  LCP ${audits['largest-contentful-paint'].displayValue}` +
        `  TBT ${audits['total-blocking-time'].displayValue}` +
        `  CLS ${audits['cumulative-layout-shift'].displayValue}\n`,
    );
  }
} finally {
  await browser?.close();
  // The tree goes first: killing the shell alone leaves vite orphaned and taskkill can no
  // longer reach it through the shell's pid.
  if (process.platform === 'win32' && server.pid) {
    try {
      execSync(`taskkill /pid ${server.pid} /T /F`, { stdio: 'ignore' });
    } catch {
      // already gone
    }
  }
  server.kill();
}
process.stdout.write(`Reports in ${reportDir}/\n`);
process.exit(failed ? 1 : 0);
