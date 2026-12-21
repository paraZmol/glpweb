import { ChevronRight } from 'lucide-react';
import { NavLink } from 'react-router';
import { StateChip } from '@/components/common/state-chip';
import { DEFAULT_TIMEZONE } from '@/domain/tenancy/constants';
import { listingStateOf, type PlatformListFilter } from '@/domain/tenancy/listing';
import type { ListedDistributor } from '@/features/platform/platform-actions';
import { formatDateTime } from '@/lib/format-date';
import { ICON_STROKE } from '@/lib/icons';
import { distributorPath, platformListingPath } from '@/lib/routes';
import {
  FROM_LIST_STATE,
  LISTING_LABELS,
  PLAN_LABELS,
  searchOf,
  trialEndLine,
  trialLeftLabel,
} from './listing-labels';

type RowProps = { listed: ListedDistributor; filter: PlatformListFilter; now: Date };

/** One distributor of a list of the platform panel, with what its control document holds. */
export function DistributorRow({ listed, filter, now }: RowProps) {
  const { distributorId, control } = listed;
  const listing = LISTING_LABELS[listingStateOf(control, now)];
  const founded = `Alta del ${formatDateTime(control.createdAt, DEFAULT_TIMEZONE)}`;
  const isStopped = control.status === 'suspended' || control.status === 'pastDue';
  const isTrialList = filter === 'trialEnding';
  const trialLeft = isTrialList ? trialLeftLabel(control, now) : null;
  return (
    <li>
      <NavLink
        to={{ pathname: platformListingPath(distributorId), search: searchOf(filter) }}
        state={FROM_LIST_STATE}
        className="flex items-center gap-3 rounded-lg px-3 py-3 transition-colors motion-fast hover:bg-muted aria-[current=page]:bg-muted aria-[current=page]:inset-ring-[1.5px] aria-[current=page]:inset-ring-border"
      >
        <div className="min-w-0 flex-1">
          {/* The name leads. A control document older than its copy shows when it was founded. */}
          <p className="line-clamp-2 font-heading text-[1.0625rem] leading-snug font-bold wrap-anywhere">
            {control.distributorName ?? founded}
          </p>
          {control.slug && (
            <p className="mt-0.5 truncate font-semibold text-muted-foreground">
              {distributorPath(control.slug)}
            </p>
          )}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {trialLeft && (
              <StateChip state={trialLeft.state} className="tabular-nums">
                {trialLeft.text}
              </StateChip>
            )}
            <StateChip state={listing.state}>{listing.text}</StateChip>
            {isStopped && (
              <span className="rounded-full px-2.5 py-1 text-[0.8125rem] font-bold text-muted-foreground inset-ring-[1.5px] inset-ring-border">
                {PLAN_LABELS[control.status]}
              </span>
            )}
          </div>
          <div className="mt-2 text-[0.8125rem] text-muted-foreground">
            {isTrialList && (
              <p className="truncate font-semibold text-foreground tabular-nums">
                {trialEndLine(control, now)}
              </p>
            )}
            <p className="truncate tabular-nums">
              {control.distributorName ? founded : 'Sin nombre en la lista'}
            </p>
            <p className="truncate">Identificador {distributorId}</p>
          </div>
        </div>
        <ChevronRight
          aria-hidden="true"
          className="size-5 shrink-0 text-muted-foreground"
          strokeWidth={ICON_STROKE}
        />
      </NavLink>
    </li>
  );
}
