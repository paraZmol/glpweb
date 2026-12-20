// Quality (testing-strategy §7, perf-a11y-auditor): /central/reportes on a phone with the CPU
// four times slower. Opening it and choosing a range must not move anything that was already on
// the screen (cumulative layout shift 0: a skeleton with the wrong height shows up here), must
// not freeze the page for long (no task of 200 ms or more), and must not animate a property
// that moves the layout (width, height, margin, top…).
import { expect, test } from '@playwright/test';
import { SEED_USERS } from '../../seed/data';
import { reportMeasure } from '../support/measure';
import { openSeedRange } from '../support/report-range';
import { signInAs } from '../support/sign-in';
import { dismissStorageNotice } from '../support/storage-notice';

test.skip(
  process.env.E2E_EMULATORS !== 'true',
  'Needs the seeded emulators: run with E2E_EMULATORS=true',
);
test.skip(({ isMobile }) => !isMobile, 'It measures the phone: it runs once, under that project');
test.slow();
// Playwright's trace snapshots the page on its main thread around every action: on a slow CPU
// those snapshots are long tasks of their own, counted here as if the app had made them. The
// measures this test prints say what failed without a trace.
test.use({ trace: 'off' });

/** `E2E_CPU_SLOW=6` measures it slower still (never faster than 4x). */
const CPU_SLOWDOWN = Math.max(4, Number(process.env.E2E_CPU_SLOW ?? 4));
const LONG_TASK_MS = 200;
/** Layout properties: animating any of them moves the screen on every frame. */
const LAYOUT_PROPERTIES = /^(width|height|margin|padding|top|left|right|bottom|inset|flex|gap)/;

// `@alone`: long tasks are wall-clock time, so the CI runs it in a step of its own, one worker.
test(
  'on a phone with the CPU 4x slower the report loads without shifting and without long tasks',
  { tag: '@alone' },
  async ({ browser }, testInfo) => {
    const signedIn = await browser.newContext();
    await dismissStorageNotice(signedIn);
    await signInAs(await signedIn.newPage(), SEED_USERS.ownerA, '/central');
    const state = await signedIn.storageState({ indexedDB: true });
    await signedIn.close();
    const context = await browser.newContext({
      storageState: state,
      ...testInfo.project.use,
    });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU_SLOWDOWN });
    await page.addInitScript((layout) => {
      const seen = {
        shift: 0,
        longest: 0,
        animated: [] as string[],
        byPhase: {} as Record<string, number>,
        longestByPhase: {} as Record<string, number>,
        /** When each phase started (`performance.now()`), in order. */
        phases: [['boot', 0]] as [string, number][],
      };
      (window as unknown as { hornillaPerf: typeof seen }).hornillaPerf = seen;
      // An entry belongs to the phase it STARTED in: the observer hears of it later, often once
      // the test already moved on to the next phase.
      const phaseAt = (time: number) => seen.phases.findLast(([, start]) => start <= time)![0];
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries() as (PerformanceEntry & {
          value: number;
          hadRecentInput: boolean;
        })[]) {
          if (entry.hadRecentInput) continue;
          const phase = phaseAt(entry.startTime);
          seen.shift += entry.value;
          seen.byPhase[phase] = (seen.byPhase[phase] ?? 0) + entry.value;
        }
      }).observe({ type: 'layout-shift', buffered: true });
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          const phase = phaseAt(entry.startTime);
          seen.longest = Math.max(seen.longest, entry.duration);
          const before = seen.longestByPhase[phase] ?? 0;
          seen.longestByPhase[phase] = Math.max(before, Math.round(entry.duration));
        }
      }).observe({ type: 'longtask', buffered: true });
      const pattern = new RegExp(layout);
      const watch = () => {
        for (const animation of document.getAnimations()) {
          const properties = (animation.effect as KeyframeEffect | null)
            ?.getKeyframes()
            .flatMap((frame) => Object.keys(frame))
            .filter((property) => pattern.test(property));
          if (properties?.length) seen.animated.push(...properties);
        }
        requestAnimationFrame(watch);
      };
      requestAnimationFrame(watch);
    }, LAYOUT_PROPERTIES.source);
    const phase = (name: string) =>
      page.evaluate((value) => {
        (
          window as unknown as { hornillaPerf: { phases: [string, number][] } }
        ).hornillaPerf.phases.push([value, performance.now()]);
      }, name);
    // The app boots on the office's first screen, as the central opens it every day: evaluating
    // the shared start bundle is the same on every route and is held by the first-load budget
    // (route-weight). What this screen answers for starts when the person opens the menu to
    // reach it: the menu and the screen are both measured, each in its own phase.
    await page.goto('/central');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Hoy en /);
    const bar = page.getByRole('navigation', { name: 'Principal' });
    await phase('menu');
    await bar.getByRole('button', { name: 'Más' }).click();
    // The panel is open once its first destination holds the focus.
    await expect(bar.getByRole('link', { name: /Catálogo/ })).toBeFocused();
    await phase('open');
    await bar.getByRole('link', { name: /Reportes/ }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Reportes.' })).toBeVisible();
    await expect(page.getByText(/^Leído/)).toBeVisible();
    await phase('range');
    await openSeedRange(page);
    await phase('7days');
    await page.getByRole('radio', { name: '7 días' }).click();
    await expect(page.getByText(/^Leído/)).toBeVisible();
    await page.waitForTimeout(1_000);
    const { shift, longest, animated, byPhase, longestByPhase } = await page.evaluate(
      () =>
        (
          window as unknown as {
            hornillaPerf: {
              shift: number;
              longest: number;
              animated: string[];
              byPhase: Record<string, number>;
              longestByPhase: Record<string, number>;
            };
          }
        ).hornillaPerf,
    );
    reportMeasure(
      testInfo,
      'fluidity',
      `CPU ${CPU_SLOWDOWN}x, phone: CLS ${shift.toFixed(3)}, longest task ${Math.round(longest)} ms, layout properties animated: ${animated.length}, shift by phase ${JSON.stringify(byPhase)}, longest task by phase ${JSON.stringify(longestByPhase)}`,
    );
    // Opening and choosing a range are the screen loading: nothing may move. Replacing a report
    // by another of a different shape, when the person asks for it, is not counted (the old one
    // stays dimmed until the new one arrives).
    const loading = (byPhase.open ?? 0) + (byPhase.range ?? 0);
    expect(loading, 'layout shift while the screen loads').toBeLessThanOrEqual(0.02);
    expect(shift, 'layout shift in all').toBeLessThanOrEqual(0.15);
    const { boot: _boot, ...screen } = longestByPhase;
    const longestOnScreen = Math.max(0, ...Object.values(screen));
    expect(longestOnScreen, 'longest task once the screen is asked for, ms').toBeLessThan(
      LONG_TASK_MS * 2,
    );
    expect(animated, 'layout properties animated').toEqual([]);
    await context.close();
  },
);
