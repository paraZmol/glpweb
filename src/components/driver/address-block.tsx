import { Navigation } from 'lucide-react';
import type { ReactNode } from 'react';
import { buttonClassName } from '@/components/common/button';
import { type GeoPoint, haversineKm } from '@/domain/geo/distance';
import type { DeliveryAddress } from '@/domain/orders/contact';
import { DOOR_COPY } from '@/features/customers/book-messages';
import { directionsHrefHere } from '@/lib/directions';
import { ICON_STROKE } from '@/lib/icons';
import { cn } from '@/lib/utils';

/** Closer than this, the saved point is the pin of the order: one link is enough. */
const SAME_DOOR_METERS = 15;
const METERS_PER_KM = 1000;

function DirectionsLink(props: { point: GeoPoint; label: string; main?: boolean }) {
  const { point, label, main = false } = props;
  const href = directionsHrefHere(point);
  if (!href) return null;
  // A geo: link is handed to the app by the page itself: a new tab would stay blank behind it.
  const newTab = href.startsWith('https:');
  return (
    <a
      href={href}
      target={newTab ? '_blank' : undefined}
      rel="noopener noreferrer"
      className={buttonClassName({
        variant: main ? 'ink' : 'line',
        size: 'lg',
        // The second one is contoured in ink, 2 px, like every line button of the driver (at the sun).
        className: cn(
          // A long label wraps (360 px) instead of leaving its border.
          'h-auto min-h-14 w-full rounded-lg py-3 text-balance whitespace-normal lg:w-fit',
          !main && 'border-2 border-foreground inset-ring-0',
        ),
      })}
    >
      <Navigation aria-hidden="true" strokeWidth={ICON_STROKE} />
      {label}
      <span className="sr-only"> (se abre en el mapa de tu celular)</span>
    </a>
  );
}

type AddressBlockProps = {
  address: DeliveryAddress;
  /**
   * The point a driver saved at this door, from the book of customers (PLAN 4.9; only on a phone
   * order): offered as well when it is not where the pin of the order is.
   */
  savedPoint?: GeoPoint | null;
  /**
   * "Estoy en la puerta" (PLAN 4.9), once the driver arrived: between the address and the ways to
   * get there, so it is seen whole above the bar of "Entregado" without scrolling.
   */
  door?: ReactNode;
};

/**
 * Where it goes: the address big, the reference (in Peru the address is not enough) and "Cómo
 * llegar", a link to the maps app with the pin (tracking-pwa §4): the one the phone chose on
 * Android, Google Maps elsewhere. Only for an order the driver carries: the rules hand out the
 * pin no sooner.
 */
export function AddressBlock({ address, savedPoint = null, door }: AddressBlockProps) {
  const showsSaved =
    savedPoint !== null &&
    haversineKm(savedPoint, address.point) * METERS_PER_KM > SAME_DOOR_METERS;
  return (
    <div className="flex flex-col gap-3">
      {/* At the door (phone) a size smaller: the button there must clear the bar of "Entregado". */}
      <p
        className={cn(
          'font-heading text-[2rem] leading-tight font-extrabold text-balance wrap-anywhere',
          door && 'max-lg:text-[1.75rem]',
        )}
      >
        {address.line}
      </p>
      {address.reference && (
        <p className="text-xl font-semibold wrap-anywhere">
          <span className="text-muted-foreground">Referencia: </span>
          {address.reference}
        </p>
      )}
      {door && (
        <section aria-label="Punto de la puerta" className="my-2">
          {door}
        </section>
      )}
      <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap">
        <DirectionsLink main point={address.point} label="Cómo llegar" />
        {showsSaved && <DirectionsLink point={savedPoint} label={DOOR_COPY.savedLink} />}
      </div>
    </div>
  );
}
