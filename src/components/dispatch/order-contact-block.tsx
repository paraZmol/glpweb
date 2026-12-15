import { MapPin, Phone } from 'lucide-react';
import { Bone, LoadingRegion } from '@/components/common/skeleton';
import type { OrderContact } from '@/domain/orders/contact';
import { formatPhone, telHref } from '@/domain/tenancy/contact-links';
import { ICON_STROKE } from '@/lib/icons';

type OrderContactBlockProps = {
  /** Null while it loads; `undefined` when the order has none to show. */
  contact: OrderContact | null | undefined;
  hasFailed: boolean;
};

/** Who the order is for and where it goes: only the office and the driver carrying it read it. */
export function OrderContactBlock({ contact, hasFailed }: OrderContactBlockProps) {
  if (hasFailed && !contact) {
    return (
      <p className="text-sm text-muted-foreground">No pudimos cargar los datos del cliente.</p>
    );
  }
  if (!contact) {
    return (
      <LoadingRegion label="Cargando los datos del cliente" className="flex flex-col gap-2">
        <Bone className="h-6 w-48" />
        <Bone className="h-5 w-64" />
      </LoadingRegion>
    );
  }
  const href = telHref(contact.customerPhone);
  return (
    <div className="flex flex-col gap-2">
      <p className="text-lg font-bold wrap-anywhere">{contact.customerName}</p>
      <p className="flex items-center gap-2 tabular-nums">
        <Phone aria-hidden="true" className="size-4 shrink-0" strokeWidth={ICON_STROKE} />
        {href ? (
          <a
            href={href}
            className="inline-flex min-h-11 items-center rounded-sm font-semibold text-primary-text underline underline-offset-4"
          >
            {formatPhone(contact.customerPhone)}
            <span className="sr-only"> (llamar)</span>
          </a>
        ) : (
          formatPhone(contact.customerPhone)
        )}
      </p>
      <p className="flex items-start gap-2 wrap-anywhere">
        <MapPin aria-hidden="true" className="mt-1 size-4 shrink-0" strokeWidth={ICON_STROKE} />
        <span>
          {contact.address.line}
          {contact.address.reference && (
            <span className="block text-sm text-muted-foreground">{contact.address.reference}</span>
          )}
        </span>
      </p>
    </div>
  );
}
