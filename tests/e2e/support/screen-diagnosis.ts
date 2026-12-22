// For a step that failed only on GitHub and never here (testing-strategy §6): instead of retrying
// it, the error says what the screen and the browser console showed, so the next failure on the
// CI explains itself. Only invented data of the seeded emulators can show up.
import type { Page } from '@playwright/test';

const SCREEN_CHARS = 600;
const CONSOLE_LINES = 15;
const CONSOLE_CHARS = 1500;

/** Starts writing down the console of `page`; call it before the steps worth explaining. */
export function watchConsole(page: Page): string[] {
  const lines: string[] = [];
  page.on('console', (message) => lines.push(`${message.type()}: ${message.text()}`));
  return lines;
}

/**
 * A `.catch` for an expectation: throws its error again with the text on screen and the last
 * lines of the console. It never turns a failure into a pass.
 */
export function explainFailure(page: Page, consoleLines: readonly string[]) {
  return async (error: Error): Promise<never> => {
    const shown = await page
      .locator('body')
      .innerText({ timeout: 2_000 })
      .catch(() => '(no body)');
    const logged = consoleLines.slice(-CONSOLE_LINES).join('\n').slice(-CONSOLE_CHARS);
    throw new Error(
      `${error.message}\nOn screen: ${shown.slice(0, SCREEN_CHARS)}\nConsole:\n${logged || '(nothing)'}`,
    );
  };
}
