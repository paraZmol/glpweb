import type { ReactNode, Ref } from 'react';
import { cn } from '@/lib/utils';

type InkTagProps = {
  children: ReactNode;
  className?: string;
  /** For a tag that takes the focus by script (`tabIndex={-1}`): the step of the order in hand. */
  ref?: Ref<HTMLSpanElement>;
  tabIndex?: number;
};

/** A data label of the driver ambient: ink background, not a tinted chip (ui-system §13). */
export function InkTag({ children, className, ref, tabIndex }: InkTagProps) {
  return (
    <span
      ref={ref}
      tabIndex={tabIndex}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-md bg-foreground px-2.5 py-1 font-heading text-[0.9375rem] font-bold text-background',
        className,
      )}
    >
      {children}
    </span>
  );
}
