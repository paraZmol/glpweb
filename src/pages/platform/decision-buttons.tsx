import { Button } from '@/components/common/button';
import type { DistributorControl } from '@/domain/tenancy/types';
import type { ReviewAction } from '@/features/platform/review-actions';
import { decisionCopyOf } from './decision-copy';

type DecisionButtonsProps = {
  actions: ReviewAction[];
  control: Pick<DistributorControl, 'status' | 'trialEndsAt'>;
  now: Date;
  onOpen: (action: ReviewAction) => void;
};

/** The decisions that apply, each one asking before it is taken (`ReviewDecision`). */
export function DecisionButtons({ actions, control, now, onOpen }: DecisionButtonsProps) {
  return (
    <div className="flex flex-wrap gap-3">
      {actions.map((action) => {
        const { variant, label } = decisionCopyOf(action, control, now);
        return (
          <Button
            key={action}
            type="button"
            size="sm"
            variant={variant}
            onClick={() => onOpen(action)}
          >
            {label}
          </Button>
        );
      })}
    </div>
  );
}
