import type { ReactNode } from 'react';
import { useMediaQuery } from '@/lib/use-media-query';
import { cn } from '@/lib/utils';

/** A phone so short that the address does not fit in the first view under the door button. */
const SHORT_PHONE_QUERY = '(max-width: 1023px) and (max-height: 700px)';

/**
 * "Estoy en la puerta" comes before the address, so it is seen whole over the bar of "Entregado".
 * On a short phone that leaves the address out of view: one cut line of it says where the driver
 * arrived. Not read aloud, the whole address follows.
 */
export function DoorSection({ addressLine, door }: { addressLine: string; door: ReactNode }) {
  const isShortPhone = useMediaQuery(SHORT_PHONE_QUERY);
  return (
    <div className={cn('flex flex-col gap-2', isShortPhone && '-mt-3')}>
      {isShortPhone && (
        <p aria-hidden="true" className="truncate font-heading text-xl leading-6 font-extrabold">
          {addressLine}
        </p>
      )}
      <section aria-label="Punto de la puerta">{door}</section>
    </div>
  );
}
