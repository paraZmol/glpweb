import type { ReportRange } from '../../domain/reports/range';
import type { MemberRole } from '../../domain/tenancy/types';
import { type ReloadableResource, useAsyncResource } from '../../lib/use-async-resource';
import { loadReport, type Report } from './load-report';

// The report screen (PLAN 8.1): read when the range is chosen and on `reload()`, never listened
// to and not on every return to the tab (each opening of an open day reads its orders again).

export interface ReportParams {
  distributorId: string;
  role: MemberRole;
  uid: string;
  currency: string;
  range: ReportRange;
}

/**
 * The report of `params.range`; pass null while the distributor, the role or the range is not
 * known. Errors: `PermissionDeniedError` (a driver), `ReportRangeError` (the range), and the data
 * errors (offline, busy). Cost: see `loadReport`.
 */
export function useReport(params: ReportParams | null): ReloadableResource<Report> {
  const key =
    params &&
    `report:${params.distributorId}:${params.role}:${params.uid}:${params.range.from}:${params.range.to}`;
  return useAsyncResource(key, () => {
    if (!params) return Promise.reject(new Error('No report asked for'));
    return loadReport({ ...params, now: new Date() });
  });
}
