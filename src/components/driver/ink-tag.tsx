import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** A data label of the driver ambient: ink background, not a tinted chip (ui-system §13). */
export function InkTag({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-md bg-foreground px-2.5 py-1 font-heading text-[0.9375rem] font-bold text-background',
        className,
      )}
    >
      {children}
    </span>
  );
}
