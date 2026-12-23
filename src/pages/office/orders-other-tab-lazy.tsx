import { lazy } from 'react';
import { Bone, LoadingRegion } from '@/components/common/skeleton';

// Ratings, blocked accounts and the book open on a tap: they load apart, so the board paints with
// less code (route budget, testing-strategy §7).
export const OrdersOtherTab = lazy(() =>
  import('./orders-other-tab').then((m) => ({ default: m.OrdersOtherTab })),
);

export const OTHER_TAB_LOADING = (
  <LoadingRegion label="Cargando" className="flex flex-col gap-3">
    <Bone className="h-40 rounded-lg" />
    <Bone className="h-24 rounded-lg" />
  </LoadingRegion>
);
