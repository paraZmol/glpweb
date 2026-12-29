import { Phone } from 'lucide-react';
import { buttonClassName } from '@/components/common/button';
import { telHref } from '@/domain/tenancy/contact-links';
import { ICON_STROKE } from '@/lib/icons';
import { cn } from '@/lib/utils';

type CallCentralProps = {
  /** The public phone of the distributor, as stored. */
  phone: string;
  label?: string;
  className?: string;
};

/** The way out of every stuck state of the driver: a call to the office. Nothing without a valid phone. */
export function CallCentral({ phone, label = 'Llamar a la central', className }: CallCentralProps) {
  const href = telHref(phone);
  if (!href) return null;
  return (
    <a
      href={href}
      className={buttonClassName({
        variant: 'line',
        size: 'lg',
        wraps: true,
        className: cn('h-14 rounded-lg border-2 border-foreground px-4 inset-ring-0', className),
      })}
    >
      <Phone aria-hidden="true" strokeWidth={ICON_STROKE} />
      {label}
    </a>
  );
}
