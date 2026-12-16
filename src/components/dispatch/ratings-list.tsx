import { Bone, LoadingRegion } from '@/components/common/skeleton';
import { EmptyState, ErrorState } from '@/components/common/state-views';
import { Panel } from '@/components/layout/page-header';
import { RefreshLine } from '@/components/orders/refresh-line';
import { RatingStars } from '@/components/orders/rating-stars';
import { DEFAULT_TIMEZONE } from '@/domain/tenancy/constants';
import { OfflineError } from '@/domain/tenancy/errors';
import { shortOrderId } from '@/features/orders/office-board';
import { type RatedDelivery, useRatedDeliveries } from '@/features/orders/ratings';
import { formatDateTime, formatTime } from '@/lib/format-date';
import { useLastSeen } from '@/lib/use-last-seen';
import { useOnlineStatus } from '@/lib/use-online-status';

const LOW_SCORE = 2;

/** Who delivered it: the name on the staff, or a plain line for someone no longer there. */
const driverLabel = (delivery: RatedDelivery) =>
  delivery.driverName ?? 'alguien que ya no está en el personal';

/** One rating: who delivered, which order and when, the stars, and a nudge when it is low. */
export function RatingRow({ delivery }: { delivery: RatedDelivery }) {
  const { rating } = delivery;
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-4">
      <div className="min-w-0">
        <p className="font-bold wrap-anywhere">Entrega de {driverLabel(delivery)}</p>
        <p className="text-sm text-muted-foreground tabular-nums">
          Pedido {shortOrderId(rating.orderId)} ·{' '}
          {formatDateTime(rating.createdAt, DEFAULT_TIMEZONE)}
        </p>
        {rating.score <= LOW_SCORE && (
          <p className="mt-1 text-sm font-semibold">
            Calificación baja: conversa con quien entregó.
          </p>
        )}
      </div>
      <RatingStars value={rating.score} compact />
    </li>
  );
}

/**
 * "Calificaciones" (PLAN 4.6, user 2026-12-13): the latest ratings customers gave to the person
 * who delivered their order, newest first, with the driver's name. The owner and the dispatcher
 * only; drivers never see it, and nobody sees those of its own deliveries (user, 2026-12-14).
 * Read when it opens, not live.
 */
export function RatingsList({
  distributorId,
  readerUid,
}: {
  distributorId: string;
  readerUid: string;
}) {
  const ratings = useRatedDeliveries(distributorId, readerUid);
  const isOnline = useOnlineStatus();
  // The last list stays while it is read again or the new read fails; it says when it was read.
  const seen = useLastSeen(ratings, `${distributorId}:${readerUid}`);
  const list = seen.data;
  if (ratings.status === 'error' && list === undefined) {
    return (
      <ErrorState
        title={isOnline ? 'No pudimos cargar las calificaciones.' : 'Sin conexión.'}
        description={
          !isOnline || ratings.error instanceof OfflineError
            ? 'Para ver las calificaciones necesitas internet. Vuelve a intentar cuando regrese la señal.'
            : 'Algo falló de nuestro lado o en la conexión. Vuelve a intentar en un momento.'
        }
        onRetry={ratings.reload}
        error={ratings.error}
        className="rounded-lg"
      />
    );
  }
  if (list === undefined) {
    return (
      <LoadingRegion label="Cargando las calificaciones" className="flex flex-col gap-3">
        <Bone className="h-20 rounded-lg" />
        <Bone className="h-20 rounded-lg" />
      </LoadingRegion>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      {/* Not live: it was read at that hour, and "Actualizar" reads it again. */}
      <RefreshLine
        seenAt={seen.seenAt}
        isOffline={
          !isOnline || (ratings.status === 'error' && ratings.error instanceof OfflineError)
        }
        failure={
          ratings.status === 'error' && seen.seenAt
            ? `No pudimos actualizar: mostrando la lista de las ${formatTime(seen.seenAt, DEFAULT_TIMEZONE)}.`
            : null
        }
        onReload={ratings.reload}
        seenLabel="Lista leída"
      />
      <RatingsPanel list={list} />
    </div>
  );
}

function RatingsPanel({ list }: { list: readonly RatedDelivery[] }) {
  if (list.length === 0) {
    return (
      <Panel dense>
        <EmptyState
          title="Aún no hay calificaciones."
          description="Cuando un cliente califique cómo lo atendió quien le entregó el pedido, la verás aquí. El personal de reparto no ve las calificaciones."
        />
      </Panel>
    );
  }
  return (
    <Panel dense>
      <p className="text-sm text-muted-foreground">
        El trato de quien entregó, de la más nueva a la más antigua. Las ven solo quien es titular y
        la central, y nadie ve las de sus propias entregas.
      </p>
      <ul aria-label="Calificaciones" className="mt-2 flex flex-col divide-y">
        {list.map((delivery) => (
          <RatingRow key={delivery.rating.orderId} delivery={delivery} />
        ))}
      </ul>
    </Panel>
  );
}
