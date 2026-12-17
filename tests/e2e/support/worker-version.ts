// A "new version" of the service worker for one browser context only (PLAN 7.2 tests).
//
// The E2E run serves ONE build to every worker at once (`--workers=4` on CI). Rewriting
// `dist-e2e-<lane>/sw.js` on disk would hand the altered worker to any other spec that registers
// it meanwhile. `page.route` / `context.route` cannot help: Chromium fetches the worker script of
// an update check outside the page, where Playwright does not route. So the preview server does
// it: a request for `/sw.js` that carries the cookie below gets the built file plus a comment
// naming that version. Cookies belong to one context, so nothing leaks to another test.
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { Page } from '@playwright/test';
import type { Plugin } from 'vite';

const COOKIE = 'e2e-worker-version';
const WORKER_PATH = '/sw.js';

/** The version a request asks for, if it carries the cookie. */
function versionOf(cookieHeader: string | undefined): string | undefined {
  const pair = cookieHeader
    ?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${COOKIE}=`));
  return pair?.slice(COOKIE.length + 1) || undefined;
}

/**
 * Vite plugin for `vite preview` only (the build output is untouched). It is on when the E2E
 * web server sets E2E_WORKER_VERSIONS=true (playwright.config.ts).
 */
export function e2eWorkerVersions(): Plugin {
  let outDir = '';
  return {
    name: 'e2e-worker-versions',
    apply: () => process.env.E2E_WORKER_VERSIONS === 'true',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    configurePreviewServer(server) {
      server.middlewares.use((request, response, next) => {
        const version = versionOf(request.headers.cookie);
        if (request.url !== WORKER_PATH || !version) return next();
        readFile(resolve(outDir, 'sw.js'), 'utf8').then((built) => {
          response.setHeader('Content-Type', 'text/javascript; charset=utf-8');
          response.setHeader('Cache-Control', 'no-cache');
          response.end(`${built}\n// e2e: new version ${version}\n`);
        }, next);
      });
    },
  };
}

/**
 * Publishes a new version of the worker for this page's context only: its next update check
 * (its own or `registration.update()`) finds a worker that differs from the one running.
 */
export async function publishWorkerVersion(page: Page, label = 'e2e'): Promise<void> {
  const value = `${label}-${Date.now()}`.replace(/[^\w-]/g, '_');
  const url = new URL(page.url()).origin;
  await page.context().addCookies([{ name: COOKIE, value, url }]);
}
