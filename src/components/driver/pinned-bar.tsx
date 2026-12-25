import type { ReactNode } from 'react';
import { usePinnedBarHeight } from '@/lib/use-pinned-bar-height';
import { cn } from '@/lib/utils';

type PinnedBarProps = {
  /** Pinned over the bottom bar on a phone; false lets it follow the page (number pad open). */
  isPinned: boolean;
  children: ReactNode;
};

/**
 * The bar of "Entregado", pinned over the phone's bottom bar. While pinned, the page keeps its
 * height free (`--pinned-bar-height` in `scroll-padding-bottom`): what Tab or a script brings into
 * view stops above it. Its own controls need not clear it, hence the negative margin on them.
 */
export function PinnedBar({ isPinned, children }: PinnedBarProps) {
  const ref = usePinnedBarHeight<HTMLDivElement>(isPinned);
  return (
    <div
      ref={ref}
      className={cn(
        'z-10 flex flex-col gap-2 lg:static',
        '[&_*]:scroll-mb-[calc(var(--pinned-bar-height)*-1)]',
        isPinned &&
          'sticky bottom-[calc(var(--bottom-nav-height)+0.75rem)] bg-background pt-2 pb-1 lg:bg-transparent',
      )}
    >
      {children}
    </div>
  );
}
