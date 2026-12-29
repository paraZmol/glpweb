import { MessageCircle, Phone } from 'lucide-react';
import { buttonClassName } from '@/components/common/button';
import type { ContactDetails } from '@/domain/orders/contact';
import { formatPhone, telHref, whatsappHref } from '@/domain/tenancy/contact-links';
import { ICON_STROKE } from '@/lib/icons';

// Two equal columns while a column (8 rem, it grows with the system text) holds "WhatsApp"; one
// under the other when it does not (a large text on a narrow phone squeezed it out of its button).
const BUTTON = buttonClassName({
  variant: 'line',
  size: 'lg',
  className: 'h-14 rounded-lg border-2 border-foreground px-2 inset-ring-0',
});

/** Who receives it, with "Llamar" and "WhatsApp" a tap away (the links are built from the number). */
export function CustomerBlock({
  contact,
  distributorName,
}: {
  contact: Pick<ContactDetails, 'customerName' | 'customerPhone'>;
  distributorName: string;
}) {
  const call = telHref(contact.customerPhone);
  const chat = whatsappHref(
    contact.customerPhone,
    `Hola, soy quien te lleva el gas de ${distributorName}.`,
  );
  return (
    <div className="flex flex-col gap-3">
      <p className="text-xl font-bold wrap-anywhere">{contact.customerName}</p>
      <p className="text-lg font-semibold tabular-nums">{formatPhone(contact.customerPhone)}</p>
      {(call || chat) && (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(8rem,1fr))] gap-3">
          {call && (
            <a href={call} className={BUTTON}>
              <Phone aria-hidden="true" strokeWidth={ICON_STROKE} />
              Llamar<span className="sr-only"> a {contact.customerName}</span>
            </a>
          )}
          {chat && (
            <a href={chat} target="_blank" rel="noopener noreferrer" className={BUTTON}>
              <MessageCircle aria-hidden="true" strokeWidth={ICON_STROKE} />
              WhatsApp
              <span className="sr-only"> con {contact.customerName} (se abre en otra pestaña)</span>
            </a>
          )}
        </div>
      )}
    </div>
  );
}
