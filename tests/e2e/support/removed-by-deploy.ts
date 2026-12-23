import type { Route } from '@playwright/test';

/**
 * What Hosting answers for a script a new deploy removed: every path it does not have is rewritten
 * to the app's page (firebase.json), so the browser gets HTML where it asked for a script. A
 * download that is merely cut (`route.abort()`) is a connection problem, not a new version.
 */
export function answerAsRemovedByDeploy(route: Route) {
  return route.fulfill({
    status: 200,
    contentType: 'text/html',
    body: '<!doctype html><title>Hornilla</title>',
  });
}
