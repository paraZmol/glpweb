import { useState } from 'react';
import { Button } from '@/components/common/button';
import { InlineAlert } from '@/components/common/inline-alert';
import { Bone, LoadingRegion } from '@/components/common/skeleton';
import { EmptyState, ErrorState } from '@/components/common/state-views';
import { OfflineError } from '@/domain/tenancy/errors';
import type { PlatformListFilter } from '@/domain/tenancy/listing';
import type { PlatformDistributors } from '@/features/platform/use-platform-distributors';
import { DistributorRow } from './distributor-row';
import { FILTER_COPY } from './listing-labels';

const SKELETON_ROWS = 3;

type ListProps = { filter: PlatformListFilter; list: PlatformDistributors };

/**
 * One list of the platform panel (PLAN 2.11, 9.1a), a page at a time in the order the repository
 * gives: the listings that wait for a decision, the approved distributors, the trials that end
 * soon (by the end of the trial, with the days left) or the suspended ones. Each row is what
 * the control document holds, which includes the name and the link.
 */
export function DistributorList({ filter, list }: ListProps) {
  // Judged once when the list is shown: a state does not flip under the reader.
  const [now] = useState(() => new Date());
  if (list.status === 'error') {
    const isOffline = list.error instanceof OfflineError;
    return (
      <ErrorState
        className="shadow-none"
        title={isOffline ? 'Sin conexión.' : 'No pudimos cargar esta lista.'}
        description="Vuelve a intentar en un momento."
        onRetry={list.reload}
        error={list.error}
      />
    );
  }
  if (list.status !== 'ready') {
    return (
      <LoadingRegion label="Cargando la lista" className="flex flex-col gap-2">
        {Array.from({ length: SKELETON_ROWS }, (_unused, index) => (
          <Bone key={index} className="h-36 rounded-lg" />
        ))}
      </LoadingRegion>
    );
  }
  if (list.items.length === 0) return <EmptyState {...FILTER_COPY[filter].empty} />;
  return (
    <>
      <ul className="flex flex-col gap-1">
        {list.items.map((listed) => (
          <DistributorRow key={listed.distributorId} listed={listed} filter={filter} now={now} />
        ))}
      </ul>
      {list.loadMoreError !== null && (
        <InlineAlert tone="error" className="mt-3">
          No pudimos cargar más. Vuelve a intentar.
        </InlineAlert>
      )}
      {list.hasMore && (
        <Button
          type="button"
          variant="line"
          size="sm"
          className="mt-3 w-full"
          loading={list.isLoadingMore}
          loadingLabel="Cargando más…"
          onClick={list.loadMore}
        >
          Cargar más
        </Button>
      )}
    </>
  );
}
