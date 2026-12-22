import { Suspense } from 'react';
import { ErrorState } from '@/components/common/state-views';
import type { GeoPoint } from '@/domain/geo/distance';
import { lazyWithRetry } from '@/lib/lazy-with-retry';
import { ResultsView } from './results-view';

// The search code did not arrive: a connection problem with its own retry, never "versión nueva"
// (field-tester, 2026-12-22).
const NearbyResults = lazyWithRetry(
  () => import('./nearby-results'),
  ({ onRetry }) => (
    <ErrorState
      title="Sin conexión."
      description="No pudimos cargar la búsqueda de distribuidoras. Tu ubicación sigue guardada: vuelve a intentar cuando tengas señal."
      onRetry={onRetry}
    />
  ),
);

const NOTHING_TO_RETRY = () => {};
// Only read by a list with results, which these two states never have.
const NO_CLOCK = new Date(0);

/** What shows before there is a search: no point yet, or the search code still on its way. */
function Placeholder({ status }: { status: 'idle' | 'loading' }) {
  return <ResultsView resource={{ status }} isOnline onRetry={NOTHING_TO_RETRY} now={NO_CLOCK} />;
}

/**
 * Results of the finder for a point (PLAN 2.6). Without a point nothing is fetched, not even
 * the code that talks to the database; with one, the skeleton holds the place until it arrives.
 */
export function DistributorFinder({ point }: { point: GeoPoint | null }) {
  if (point === null) return <Placeholder status="idle" />;
  return (
    <Suspense fallback={<Placeholder status="loading" />}>
      <NearbyResults point={point} />
    </Suspense>
  );
}
