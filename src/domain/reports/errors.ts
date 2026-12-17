import { DomainError } from '../tenancy/errors';
import type { ReportRangeIssue } from './range';

/** The days asked for cannot make a report; `issue` says why (`reportRangeIssue`). */
export class ReportRangeError extends DomainError {
  constructor(readonly issue: ReportRangeIssue) {
    super(`The report range is not valid: ${issue}`);
  }
}
