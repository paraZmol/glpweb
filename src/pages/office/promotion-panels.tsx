import { lazy } from 'react';
import { Bone } from '@/components/common/skeleton';

// The new promotion opens on a tap: it loads apart, so the list paints with less code (route budget).
export const PromotionFormPanel = lazy(() =>
  import('./promotion-form-panel').then((m) => ({ default: m.PromotionFormPanel })),
);
export const FORM_LOADING = <Bone className="h-96 rounded-lg" />;
