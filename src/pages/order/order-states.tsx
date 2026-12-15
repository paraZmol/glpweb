import { ButtonLink } from '@/components/common/button';
import { Bone, LoadingRegion } from '@/components/common/skeleton';
import { ErrorState } from '@/components/common/state-views';
import { usePageTitle } from '@/lib/page-title';
import { distributorPath, ROUTES } from '@/lib/routes';

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto w-full max-w-xl flex-1 px-4 py-10 lg:py-16">{children}</div>;
}

/** What the route says while ordering is not open: nothing is read, nothing can be sent. */
export function OrdersClosed({ slug }: { slug: string }) {
  usePageTitle('Pedidos');
  return (
    <Centered>
      <h1 className="text-[2.125rem] font-extrabold text-balance lg:text-5xl">
        Los pedidos todavía no están abiertos.
      </h1>
      <p className="mt-4 text-lg text-muted-foreground">
        Pedir desde Hornilla se abre cuando se cumplan los requisitos de lanzamiento.
      </p>
      <div className="mt-8 flex flex-wrap gap-3">
        <ButtonLink to={distributorPath(slug)} variant="primary">
          Ver la distribuidora
        </ButtonLink>
        <ButtonLink to={ROUTES.home} variant="line">
          Ir al inicio
        </ButtonLink>
      </div>
    </Centered>
  );
}

/** The shape of the form while the distributor and its prices arrive. */
export function OrderSkeleton() {
  return (
    <LoadingRegion
      label="Cargando tu pedido"
      className="mx-auto w-full max-w-7xl px-4 py-8 lg:px-8"
    >
      <Bone className="h-5 w-40" />
      <Bone className="mt-4 h-12 w-72 max-w-full" />
      <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_26rem]">
        <div className="grid gap-3 lg:grid-cols-2">
          <Bone className="h-48 rounded-xl" />
          <Bone className="h-48 rounded-xl" />
        </div>
        <Bone className="h-72 rounded-xl" />
      </div>
    </LoadingRegion>
  );
}

type OrderLoadErrorProps = { isOffline: boolean; onRetry: () => void; slug: string };

export function OrderLoadError({ isOffline, onRetry, slug }: OrderLoadErrorProps) {
  return (
    <Centered>
      <ErrorState
        title={isOffline ? 'Sin conexión.' : 'No pudimos cargar el pedido.'}
        description={
          isOffline
            ? 'Para hacer un pedido necesitas internet. Vuelve a intentar cuando regrese la señal.'
            : 'Algo falló de nuestro lado o en la conexión. Vuelve a intentar en un momento.'
        }
        onRetry={onRetry}
        secondaryAction={
          <ButtonLink to={distributorPath(slug)} variant="line">
            Volver a la distribuidora
          </ButtonLink>
        }
      />
    </Centered>
  );
}

/** The distributor is not taking orders right now, or has no prices to order from. */
export function NothingToOrder({ slug, text }: { slug: string; text: string }) {
  return (
    <Centered>
      <h1 className="text-[2.125rem] font-extrabold text-balance">{text}</h1>
      <ButtonLink to={distributorPath(slug)} variant="primary" className="mt-8">
        Volver a la distribuidora
      </ButtonLink>
    </Centered>
  );
}
