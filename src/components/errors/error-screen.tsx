import type { ReactNode } from 'react';
import { BurnerRing } from '@/components/brand/burner-ring';
import { HornillaLogo } from '@/components/brand/hornilla-logo';
import { useFocusOnMount } from '@/lib/use-focus-on-mount';
import { cn } from '@/lib/utils';

const SYMBOL_PX = 72;
const SMALL_SYMBOL_PX = 36;

type ErrorScreenProps = {
  /** The small label above the headline: "Error 404". Absent for what is not a fault. */
  code?: string;
  /** The headline; wrap its key phrase in `Highlight`. */
  title: ReactNode;
  description: ReactNode;
  /** The ways on: one `primary` button first, then at most one `line` button. */
  actions: ReactNode;
  className?: string;
  /** The screen itself says there is no connection: the offline strip steps aside (index.css). */
  saysOffline?: boolean;
};

/** On a phone: a small tile with the symbol above the text. */
function SmallArt() {
  return (
    <div
      aria-hidden="true"
      className="mb-6 grid size-16 place-items-center rounded-xl bg-card text-muted-foreground shadow-card lg:hidden"
    >
      <HornillaLogo variant="symbol" tone="mono" size={SMALL_SYMBOL_PX} />
    </div>
  );
}

/** On a desktop: the big card with the ring of the burner peeking from behind. */
function BigArt() {
  return (
    <div aria-hidden="true" className="relative mx-auto hidden size-72 lg:block">
      <BurnerRing className="-top-6 -right-10 size-60" />
      <div className="relative grid size-full place-items-center rounded-2xl bg-card shadow-float">
        <span className="text-muted-foreground">
          <HornillaLogo variant="symbol" tone="mono" size={SYMBOL_PX} />
        </span>
      </div>
    </div>
  );
}

/**
 * The one look of every error screen (PLAN 4.7): small code, big headline with the marker
 * band, two short lines and the ways on, with the symbol of Hornilla next to it. The caller
 * puts it inside a frame (`ErrorFrame` when the screen has none of its own). The headline takes
 * the focus as it appears, like `JoinStop`: the screen it replaces may have held it.
 */
export function ErrorScreen(props: ErrorScreenProps) {
  const { code, title, description, actions, className, saysOffline = false } = props;
  const heading = useFocusOnMount<HTMLHeadingElement>();
  return (
    <div
      data-offline-screen={saysOffline ? '' : undefined}
      className={cn(
        'mx-auto grid w-full max-w-7xl flex-1 content-center gap-12 overflow-x-clip px-4 py-10 lg:grid-cols-[1.2fr_1fr] lg:items-center lg:px-8 lg:py-24',
        className,
      )}
    >
      <section>
        <SmallArt />
        {code && (
          <p className="font-heading text-lg font-bold text-muted-foreground tabular-nums">
            {code}
          </p>
        )}
        <h1
          ref={heading}
          tabIndex={-1}
          className="mt-2 text-[2.625rem] font-extrabold text-balance outline-none lg:text-7xl"
        >
          {title}
        </h1>
        <p className="mt-5 max-w-120 text-lg text-muted-foreground lg:text-xl">{description}</p>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap">{actions}</div>
      </section>
      <BigArt />
    </div>
  );
}
