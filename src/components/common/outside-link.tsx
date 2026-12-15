import { ExternalLink } from 'lucide-react';
import type { ReactNode } from 'react';
import { ICON_STROKE } from '@/lib/icons';

type OutsideLinkProps = {
  /** A full address of another site. It never receives where the person came from. */
  href: string;
  children: ReactNode;
  /** Tooltip, for example the site it leads to. */
  title?: string;
  /** Inside a sentence: flows with the text instead of being a box that breaks the line. */
  inline?: boolean;
};

/** A link to another site: always in another tab, with its icon and said to screen readers. */
export function OutsideLink({ href, children, title, inline = false }: OutsideLinkProps) {
  return (
    <a
      href={href}
      title={title}
      target="_blank"
      rel="noopener noreferrer"
      className={
        inline
          ? 'rounded-sm font-semibold text-flame-text underline underline-offset-4'
          : 'inline-flex items-center gap-1.5 rounded-sm font-semibold text-flame-text underline underline-offset-4'
      }
    >
      <ExternalLink
        aria-hidden="true"
        className={inline ? 'mr-1 inline size-4 align-[-0.125em]' : 'size-4 shrink-0'}
        strokeWidth={ICON_STROKE}
      />
      {children}
      <span className="sr-only"> (se abre en otra pestaña)</span>
    </a>
  );
}
