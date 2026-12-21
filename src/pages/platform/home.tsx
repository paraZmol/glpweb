import { ArrowLeft } from 'lucide-react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { Button, ButtonLink } from '@/components/common/button';
import { PageHeader, Panel } from '@/components/layout/page-header';
import type { PlatformListFilter } from '@/domain/tenancy/listing';
import { usePlatformDistributors } from '@/features/platform/use-platform-distributors';
import { ICON_STROKE } from '@/lib/icons';
import { usePageTitle } from '@/lib/page-title';
import { ROUTES } from '@/lib/routes';
import { useIsDesktop } from '@/lib/use-media-query';
import { DistributorList } from './distributor-list';
import { ListFilter } from './list-filter';
import { FILTER_COPY, filterOf, isFromList, platformListPath } from './listing-labels';
import { ReviewPane } from './review-pane';

const REVIEW_TITLE = 'Revisar una distribuidora';
const BACK_LABEL = 'Volver a la lista';

/**
 * Phone, with a distributor open: the way back. Through the history when it was opened from a
 * row, so the list comes back with what was loaded and where it was scrolled.
 */
function BackToList({ filter }: { filter: PlatformListFilter }) {
  const navigate = useNavigate();
  const { state } = useLocation();
  const arrow = <ArrowLeft aria-hidden="true" strokeWidth={ICON_STROKE} />;
  if (!isFromList(state)) {
    return (
      <ButtonLink to={platformListPath(filter)} variant="quiet" size="sm">
        {arrow}
        {BACK_LABEL}
      </ButtonLink>
    );
  }
  return (
    <Button type="button" variant="quiet" size="sm" onClick={() => void navigate(-1)}>
      {arrow}
      {BACK_LABEL}
    </Button>
  );
}

/**
 * `/plataforma` (PLAN 2.11, 9.1a): the distributors of the platform in four lists — the listings
 * that wait for its review (the one it opens on), the approved ones, the trials that end within
 * a week or are over, and the suspended ones — and, for
 * the one that is open, everything needed to decide. The list is chosen with `?estado=` and
 * gives the screen its title; a distributor opened by its address brings its own list. Phone:
 * the list, then the distributor on its own screen, titled as a review (a list title over a
 * distributor that has just left that list would contradict it). Desktop: the list on the left
 * and the distributor beside it. The list and the open distributor are one screen
 * (`screenKeyOf`): the rows loaded with "Cargar más" stay while distributors are opened and
 * closed. Being here grants nothing: every decision is checked again by the security rules.
 */
export function PlatformHomePage() {
  const { distributorId = null } = useParams();
  const [search] = useSearchParams();
  const filter = filterOf(search);
  const copy = FILTER_COPY[filter];
  const isDesktop = useIsDesktop();
  const list = usePlatformDistributors(filter);
  const showsList = isDesktop || distributorId === null;
  const showsReview = isDesktop || distributorId !== null;
  usePageTitle(distributorId ? REVIEW_TITLE : copy.title.replace('.', ''));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        dense
        title={showsList ? copy.title : `${REVIEW_TITLE}.`}
        lead={showsList ? copy.lead : undefined}
        aside={
          showsList ? (
            <ButtonLink to={ROUTES.account} variant="line" size="sm">
              Revisar mi cuenta
            </ButtonLink>
          ) : (
            <BackToList filter={filter} />
          )
        }
      />
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[22rem_minmax(0,1fr)] xl:grid-cols-[24rem_minmax(0,1fr)]">
        {showsList && (
          // Desktop: the list stays beside the review and scrolls inside its own panel. From
          // 1280 px it is wide enough for a row's days-left chip and its listing chip on one line.
          <Panel
            dense
            className="lg:sticky lg:top-[calc(var(--top-inset)+1.5rem)] lg:flex lg:max-h-[calc(100dvh-11rem)] lg:flex-col lg:p-4"
          >
            <ListFilter current={filter} />
            <div className="lg:-mx-2 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:px-2 lg:py-1">
              <DistributorList filter={filter} list={list} />
            </div>
          </Panel>
        )}
        {showsReview && (
          <Panel dense>
            <ReviewPane
              key={distributorId}
              distributorId={distributorId}
              filter={filter}
              onDecided={list.reload}
            />
          </Panel>
        )}
      </div>
    </div>
  );
}
