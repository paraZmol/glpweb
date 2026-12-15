import { ButtonLink } from '@/components/common/button';
import type { PublicDistributor } from '@/domain/tenancy/types';
import { orderPath } from '@/lib/routes';
import { ContactActions } from './contact-actions';

/** Desktop, ordering open: the column offers the order first and the direct way second. */
export function OrderAside({ distributor }: { distributor: PublicDistributor }) {
  return (
    <aside className="hidden lg:block">
      <div className="sticky top-[calc(var(--top-inset)+1.5rem)] rounded-2xl bg-card p-6 shadow-raised">
        <h2 className="text-2xl font-extrabold">Pide en Hornilla.</h2>
        <p className="mt-2 text-muted-foreground">
          Elige tus balones, marca dónde los recibes y {distributor.name} te los lleva. Pagas al
          recibir.
        </p>
        <ButtonLink
          to={orderPath(distributor.slug)}
          variant="primary"
          size="lg"
          className="mt-5 w-full"
        >
          Hacer un pedido
        </ButtonLink>
        <p className="mt-5 mb-3 text-sm font-semibold text-muted-foreground">
          ¿Prefieres hablar con ella?
        </p>
        <ContactActions distributor={distributor} emphasis="line" className="grid" />
      </div>
    </aside>
  );
}

/** Phone, ordering open: the order is the one action within reach, the direct way beside it. */
export function OrderBar({ distributor }: { distributor: PublicDistributor }) {
  return (
    <div
      data-bottom-nav=""
      className="fixed inset-x-0 bottom-0 z-30 flex flex-col gap-2 bg-card px-4 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] shadow-raised lg:hidden"
    >
      <ButtonLink to={orderPath(distributor.slug)} variant="primary" size="lg">
        Hacer un pedido
      </ButtonLink>
      <ContactActions distributor={distributor} emphasis="line" className="flex-nowrap" />
    </div>
  );
}
