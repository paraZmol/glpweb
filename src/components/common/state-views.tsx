import { RefreshCw, TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { HornillaLogo } from '@/components/brand/hornilla-logo';
import { isServiceBusy } from '@/lib/error-kind';
import { ICON_STROKE } from '@/lib/icons';
import { useFocusOnMount } from '@/lib/use-focus-on-mount';
import { cn } from '@/lib/utils';
import { Button } from './button';

const EMPTY_SYMBOL_PX = 64;
/** What every failed read says when the service is full (PLAN 4.7). */
export const BUSY_TITLE = 'Hornilla está muy ocupado ahora.';
export const BUSY_DESCRIPTION = 'Vuelve a intentar en unos minutos.';

type EmptyStateProps = {
  /** One sentence that says what is going on. */
  title: string;
  description?: ReactNode;
  /** The way out: a button or a link. */
  action?: ReactNode;
  /** Replaces the Hornilla symbol (for example, a one-colour gas cylinder). */
  symbol?: ReactNode;
  /** 1 when the state is the whole page, which then has no other title. */
  titleLevel?: 1 | 2;
  className?: string;
};

/** Empty pattern of DIRECCION.md: one-colour symbol, what happens, and the way out. */
export function EmptyState(props: EmptyStateProps) {
  const { title, description, action, symbol, titleLevel = 2, className } = props;
  const Title = titleLevel === 1 ? 'h1' : 'h2';
  return (
    <div className={cn('flex flex-col items-start gap-4', className)}>
      <div className="text-muted-foreground">
        {symbol ?? <HornillaLogo variant="symbol" tone="mono" size={EMPTY_SYMBOL_PX} />}
      </div>
      <div>
        <Title className="text-2xl font-extrabold">{title}</Title>
        {description && <p className="mt-2 max-w-prose text-muted-foreground">{description}</p>}
      </div>
      {action}
    </div>
  );
}

type ErrorStateProps = {
  /** What failed, in plain words. */
  title: string;
  description?: ReactNode;
  onRetry?: () => void;
  /** What failed: when the service has no room left, the common "muy ocupado" words replace the text. */
  error?: unknown;
  /** Extra way out next to "Reintentar". */
  secondaryAction?: ReactNode;
  /** `h1` when the error is the whole screen; `h2` (default) when it is part of one. */
  titleLevel?: 1 | 2;
  /** The title takes the focus as it appears: the error replaced what held it. */
  takesFocus?: boolean;
  className?: string;
};

/** Error pattern of DIRECCION.md: alert icon, what failed and "Reintentar". */
export function ErrorState({
  title,
  description,
  onRetry,
  error,
  secondaryAction,
  titleLevel = 2,
  takesFocus = false,
  className,
}: ErrorStateProps) {
  const heading = useFocusOnMount<HTMLHeadingElement>();
  const isBusy = isServiceBusy(error);
  const Title = titleLevel === 1 ? 'h1' : 'h2';
  return (
    <div role="alert" className={cn('rounded-xl bg-card p-6 shadow-card', className)}>
      <TriangleAlert
        aria-hidden="true"
        className="size-8 text-state-danger-text"
        strokeWidth={ICON_STROKE}
      />
      <Title
        ref={takesFocus ? heading : undefined}
        tabIndex={takesFocus ? -1 : undefined}
        className="mt-3 text-xl font-bold outline-none"
      >
        {isBusy ? BUSY_TITLE : title}
      </Title>
      {(isBusy || description) && (
        <p className="mt-1.5 max-w-prose text-muted-foreground">
          {isBusy ? BUSY_DESCRIPTION : description}
        </p>
      )}
      <div className="mt-5 flex flex-wrap gap-3">
        {onRetry && (
          <Button variant="ink" onClick={onRetry}>
            <RefreshCw aria-hidden="true" strokeWidth={ICON_STROKE} />
            Reintentar
          </Button>
        )}
        {secondaryAction}
      </div>
    </div>
  );
}
