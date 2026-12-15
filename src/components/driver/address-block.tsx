import { Navigation } from 'lucide-react';
import { buttonClassName } from '@/components/common/button';
import type { DeliveryAddress } from '@/domain/orders/contact';
import { directionsHrefHere } from '@/lib/directions';
import { ICON_STROKE } from '@/lib/icons';

/**
 * Where it goes: the address big, the reference (in Peru the address is not enough) and "Cómo
 * llegar", a link to the maps app with the pin (tracking-pwa §4): the one the phone chose on
 * Android, Google Maps elsewhere. Only for an order the driver carries: the rules hand out the
 * pin no sooner.
 */
export function AddressBlock({ address }: { address: DeliveryAddress }) {
  const href = directionsHrefHere(address.point);
  // A geo: link is handed to the app by the page itself: a new tab would stay blank behind it.
  const newTab = href?.startsWith('https:') ?? false;
  return (
    <div className="flex flex-col gap-3">
      <p className="font-heading text-[2rem] leading-tight font-extrabold text-balance wrap-anywhere">
        {address.line}
      </p>
      {address.reference && (
        <p className="text-xl font-semibold wrap-anywhere">
          <span className="text-muted-foreground">Referencia: </span>
          {address.reference}
        </p>
      )}
      {href && (
        <a
          href={href}
          target={newTab ? '_blank' : undefined}
          rel="noopener noreferrer"
          className={buttonClassName({
            variant: 'line',
            size: 'lg',
            className: 'h-14 w-full rounded-lg border-2 border-foreground inset-ring-0 lg:w-fit',
          })}
        >
          <Navigation aria-hidden="true" strokeWidth={ICON_STROKE} />
          Cómo llegar
          <span className="sr-only"> (se abre en el mapa de tu celular)</span>
        </a>
      )}
    </div>
  );
}
