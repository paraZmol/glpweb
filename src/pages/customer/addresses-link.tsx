import { ArrowRight } from 'lucide-react';
import { ButtonLink } from '@/components/common/button';
import { Panel } from '@/components/layout/page-header';
import { ICON_STROKE } from '@/lib/icons';
import { ROUTES } from '@/lib/routes';

/** Way into the delivery addresses of the account (PLAN 4.1). */
export function AddressesLink() {
  return (
    <Panel>
      <h2 className="text-xl font-bold">Tus direcciones</h2>
      <p className="mt-1.5 text-[0.9375rem] text-muted-foreground">
        Dónde recibes tu gas, con su punto en el mapa. Guarda hasta 10.
      </p>
      <ButtonLink to={ROUTES.customerAddresses} variant="soft" className="mt-4" wraps>
        Ver mis direcciones
        <ArrowRight aria-hidden="true" strokeWidth={ICON_STROKE} />
      </ButtonLink>
    </Panel>
  );
}
