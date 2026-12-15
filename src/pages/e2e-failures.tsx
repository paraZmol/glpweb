import type { ReactNode } from 'react';
import { useParams } from 'react-router';
import { ServiceBusyError } from '@/domain/tenancy/errors';

// TEST ONLY (PLAN 4.7): a screen that fails on purpose. `scripts/check-dist.mjs` refuses a
// build that holds the marker below; without VITE_E2E_SIGN_IN the router never imports this.
const MARKER = 'hornilla-e2e-forced-failure';

export function Component(): ReactNode {
  const { kind } = useParams();
  if (kind === 'ocupado') throw new ServiceBusyError();
  throw new Error(`${MARKER}: technical detail that nobody should read`);
}
