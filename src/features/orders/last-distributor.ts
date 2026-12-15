// The distributor the customer looked at last, kept only in memory for this visit: the list of
// orders needs one and nothing says which (PLAN 4.6). It is not written to storage, so a reload
// forgets it and the list asks again.

let lastSlug: string | null = null;

export function rememberOrderDistributor(slug: string): void {
  lastSlug = slug;
}

export function recallOrderDistributor(): string | null {
  return lastSlug;
}

/** For the tests: each starts with nothing remembered. */
export function forgetOrderDistributor(): void {
  lastSlug = null;
}
