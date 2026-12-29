import { LoaderCircle } from 'lucide-react';
import type { ComponentProps } from 'react';
import { Link } from 'react-router';
import { Button as UiButton, buttonVariants } from '@/components/ui/button';
import { ICON_STROKE } from '@/lib/icons';
import { cn } from '@/lib/utils';

// Hornilla's layer over the shadcn button (ui-system §8): pill, 48 px tall, Gabarito.
const BASE = [
  'press relative rounded-full border-0 font-heading font-bold motion-instant',
  'active:not-aria-[haspopup]:translate-y-0',
  'focus-visible:ring-0 focus-visible:outline-3 focus-visible:outline-offset-2',
  'focus-visible:outline-ring focus-visible:outline-solid',
  'data-disabled:pointer-events-none data-disabled:opacity-50',
  "[&_svg:not([class*='size-'])]:size-5",
].join(' ');

const VARIANTS = {
  /** The one main action of a screen. Its text is ink, never white. */
  primary:
    'bg-primary text-primary-foreground shadow-brand hover:bg-primary hover:brightness-105 hover:saturate-105',
  ink: 'bg-foreground text-background hover:bg-foreground/90',
  soft: 'bg-primary-soft text-primary-text hover:bg-primary-soft hover:brightness-97',
  line: 'bg-card text-foreground inset-ring-[1.5px] inset-ring-border hover:bg-muted',
  /** A delicate decision (it stops a business): destructive text and contour, never a fill. */
  danger:
    'bg-card text-destructive inset-ring-[1.5px] inset-ring-destructive hover:bg-destructive/10',
  /** Low-emphasis text action; underlined so it never depends on colour alone. */
  quiet:
    'bg-transparent text-foreground underline underline-offset-4 hover:bg-muted [&>span]:underline [&>span]:underline-offset-4',
} as const;

// A finger needs 44 px (ui-system §3). The small size keeps its 40 px look and reaches them with
// an invisible area around it, so it grows nowhere: not on a phone, not on a desktop.
const TOUCH_AREA =
  'before:absolute before:inset-x-0 before:top-1/2 before:h-11 before:-translate-y-1/2';

const SIZES = {
  sm: `h-10 gap-1.5 px-4 text-[0.9375rem] ${TOUCH_AREA}`,
  md: 'h-12 gap-2 px-5 text-[1.0625rem]',
  lg: 'h-14 gap-2 px-7 text-[1.1875rem]',
} as const;

// A long label at a large system text takes two lines and the button grows, never past the
// screen. It wins over a height of the caller: the height becomes the least one.
const WRAPS = {
  sm: 'h-auto min-h-10 py-2',
  md: 'h-auto min-h-12 py-2.5',
  lg: 'h-auto min-h-14 py-3',
} as const;
const wrapsFor = (size: ButtonSize, wraps: boolean) =>
  wraps && cn('text-center text-balance whitespace-normal', WRAPS[size]);

export type ButtonVariant = keyof typeof VARIANTS;
export type ButtonSize = keyof typeof SIZES;

type Look = {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
  /** The label may take two lines (a long one, read at a large system text). */
  wraps?: boolean;
};

export function buttonClassName({
  variant = 'primary',
  size = 'md',
  className,
  wraps = false,
}: Look = {}) {
  return cn(
    buttonVariants(),
    BASE,
    VARIANTS[variant],
    SIZES[size],
    className,
    wrapsFor(size, wraps),
  );
}

type ButtonProps = Omit<ComponentProps<typeof UiButton>, 'variant' | 'size' | 'className'> &
  Look & {
    /** Shows a spinner in place of the label; the button keeps its width and ignores taps. */
    loading?: boolean;
    /** What a screen reader hears while it is loading. */
    loadingLabel?: string;
  };

export function Button({
  variant,
  size,
  className,
  loading = false,
  loadingLabel = 'Procesando…',
  wraps = false,
  disabled,
  focusableWhenDisabled = false,
  children,
  ...props
}: ButtonProps) {
  return (
    <UiButton
      {...props}
      disabled={disabled || loading}
      focusableWhenDisabled={loading || focusableWhenDisabled}
      // A caller that draws its own busy face (the door button) says it itself.
      aria-busy={loading || props['aria-busy']}
      className={cn(
        BASE,
        VARIANTS[variant ?? 'primary'],
        SIZES[size ?? 'md'],
        // While it works it still takes the presses (and ignores them): the second click of a
        // double click must not fall through to the text behind and select it.
        loading && 'select-none data-disabled:pointer-events-auto data-disabled:opacity-100',
        className,
        wrapsFor(size ?? 'md', wraps),
      )}
    >
      <span className={cn('inline-flex items-center gap-[inherit]', loading && 'invisible')}>
        {children}
      </span>
      {loading && (
        <span className="absolute inset-0 grid place-items-center">
          <LoaderCircle aria-hidden="true" className="animate-spin" strokeWidth={ICON_STROKE} />
          <span className="sr-only">{loadingLabel}</span>
        </span>
      )}
    </UiButton>
  );
}

type ButtonLinkProps = Omit<ComponentProps<typeof Link>, 'className'> & Look;

/** A navigation that looks like a button. It is a link: it opens in a new tab, has a URL. */
export function ButtonLink({ variant, size, className, wraps, ...props }: ButtonLinkProps) {
  return <Link {...props} className={buttonClassName({ variant, size, className, wraps })} />;
}
