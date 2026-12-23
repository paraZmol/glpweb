import type { ReactNode } from 'react';
import { Bone, LoadingRegion } from '@/components/common/skeleton';
import { useFocusOnMount } from '@/lib/use-focus-on-mount';
import { JoinAside } from './join-aside';

/** The invitation and, beside it (under it on a phone), what joining means. */
export function JoinFrame({
  children,
  explains = true,
}: {
  children: ReactNode;
  explains?: boolean;
}) {
  if (!explains) {
    // A refusal says only what happened and the way out: what joining means is beside the point.
    return (
      <div className="mx-auto w-full max-w-xl flex-1 px-4 pt-4 pb-14 lg:pt-16">{children}</div>
    );
  }
  return (
    <div className="mx-auto grid w-full max-w-6xl flex-1 grid-cols-[minmax(0,1fr)] items-start gap-8 px-4 pt-4 pb-14 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-14 lg:px-8 lg:pt-10">
      <div>{children}</div>
      <JoinAside />
    </div>
  );
}

/**
 * The invitation on its way, or the new panel (`takesFocus`): the button pressed to join leaves the
 * screen, so the keyboard and the screen reader stand on what is happening instead of on nothing.
 */
export function JoinSkeleton({
  label = 'Cargando la invitación',
  takesFocus = false,
}: {
  label?: string;
  takesFocus?: boolean;
}) {
  const region = useFocusOnMount<HTMLDivElement>();
  return (
    <LoadingRegion
      ref={takesFocus ? region : undefined}
      tabIndex={takesFocus ? -1 : undefined}
      label={label}
      className="flex flex-col gap-6 rounded-xl bg-card p-6 shadow-card outline-none lg:p-8"
    >
      <div className="flex items-center gap-3">
        <Bone className="size-12 rounded-lg" />
        {/* Seen, not only heard: after "Unirme" blank blocks alone do not say what is going on. */}
        {takesFocus && (
          <p aria-hidden="true" className="font-bold text-muted-foreground">
            {label}…
          </p>
        )}
      </div>
      <Bone className="h-10 w-4/5" />
      <Bone className="h-36 w-full rounded-lg" />
      <Bone className="h-14 w-full rounded-full" />
    </LoadingRegion>
  );
}
