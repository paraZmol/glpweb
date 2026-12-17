import { NO_VALUE } from '@/features/reports/report-copy';

/** A figure as it reads: the dash of a missing one is "sin dato" to a screen reader. */
export function ValueText({ value }: { value: string }) {
  if (value !== NO_VALUE) return value;
  return (
    <>
      <span aria-hidden="true">{NO_VALUE}</span>
      <span className="sr-only">sin dato</span>
    </>
  );
}
