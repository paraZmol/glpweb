import type { ReactNode, Ref } from 'react';
import { cn } from '@/lib/utils';

/** The frame of the driver ambient: a 2 px ink contour, big padding, no shadow (ui-system §13). */
export function DriverPanel({
  label,
  className,
  children,
  ref,
}: {
  /** What the section is about, for the screen reader. */
  label: string;
  className?: string;
  children: ReactNode;
  ref?: Ref<HTMLElement>;
}) {
  return (
    <section
      ref={ref}
      aria-label={label}
      className={cn('rounded-lg border-2 border-foreground bg-card p-5 lg:p-7', className)}
    >
      {children}
    </section>
  );
}
