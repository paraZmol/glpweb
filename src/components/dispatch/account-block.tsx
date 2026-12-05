import { Ban } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/common/button';
import { ConfirmPanel } from '@/components/common/confirm-panel';
import { InlineAlert } from '@/components/common/inline-alert';
import { StateChip } from '@/components/common/state-chip';
import { BLOCK_REASON_MAX_LENGTH, CustomerBlockError } from '@/domain/customers/blocking';
import type { Order } from '@/domain/orders/order';
import type { OrderActor } from '@/domain/orders/transitions';
import { DEFAULT_TIMEZONE } from '@/domain/tenancy/constants';
import { blockOrderCustomer, unblockAccount } from '@/features/customers/block-actions';
import { BLOCK_COPY, describeBlockError } from '@/features/customers/block-messages';
import { useCustomerBlock } from '@/features/customers/use-blocked-customers';
import { formatDate } from '@/lib/format-date';
import { ICON_STROKE } from '@/lib/icons';
import { useAsyncAction } from '@/lib/use-async-action';
import { useOnlineStatus } from '@/lib/use-online-status';
import { NoteField } from './note-field';

type AccountBlockProps = {
  distributorId: string;
  order: Pick<Order, 'id' | 'origin' | 'customerUid'>;
  actor: OrderActor;
  /** False when the distributor is read-only: blocking is still allowed, unblocking is not. */
  canWrite: boolean;
};

/**
 * Block or unblock the account that made an app order (PLAN 4.4, 2026-12-05). A phone order has
 * no account, so it shows nothing. The account is never told. Cost: 1 read (+1 by the rules).
 */
export function AccountBlock({ distributorId, order, actor, canWrite }: AccountBlockProps) {
  const isApp = order.origin === 'app' && order.customerUid !== null;
  const block = useCustomerBlock(distributorId, isApp ? order.customerUid : null);
  const [isAsking, setAsking] = useState(false);
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const isOnline = useOnlineStatus();
  const { isRunning, run } = useAsyncAction();
  if (!isApp || block.status !== 'ready' || actor.role === 'driver' || actor.role === 'customer') {
    return null;
  }
  const blocked = block.data;
  const role = actor.role;

  const confirm = () =>
    void run(async () => {
      setProblem(null);
      try {
        if (blocked)
          await unblockAccount(
            distributorId,
            blocked.customerUid,
            { uid: actor.uid, role },
            canWrite,
          );
        else
          await blockOrderCustomer({
            distributorId,
            order,
            actor: { uid: actor.uid, role },
            reasonText: reason,
          });
        toast.success(blocked ? BLOCK_COPY.unblocked : BLOCK_COPY.done);
        setAsking(false);
        setReason('');
        block.reload();
      } catch (error) {
        setProblem(describeBlockError(error));
      }
    });

  const readOnlyWhy = describeBlockError(new CustomerBlockError('readOnly'));
  const cannotUnblock = blocked !== null && !canWrite;
  return (
    <section aria-label="Cuenta del cliente" className="flex flex-col gap-3">
      {blocked && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <StateChip state="danger" icon={Ban}>
            Cuenta bloqueada
          </StateChip>
          <p className="text-sm text-muted-foreground tabular-nums">
            Desde el {formatDate(blocked.blockedAt, DEFAULT_TIMEZONE)}
            {blocked.reason && ` · ${blocked.reason}`}
          </p>
        </div>
      )}
      {problem && <InlineAlert tone="error">{problem}</InlineAlert>}
      {isAsking ? (
        <ConfirmPanel
          title={blocked ? BLOCK_COPY.unblockQuestion : BLOCK_COPY.question}
          actions={
            <>
              <Button variant="line" onClick={() => setAsking(false)}>
                Volver
              </Button>
              <Button
                variant="ink"
                loading={isRunning}
                loadingLabel="Guardando…"
                disabled={!isOnline}
                onClick={confirm}
              >
                {blocked ? BLOCK_COPY.unblockConfirm : BLOCK_COPY.confirm}
              </Button>
            </>
          }
        >
          <p className="mt-1 text-sm text-muted-foreground">
            {blocked ? BLOCK_COPY.unblockEffect : BLOCK_COPY.effect}
          </p>
          {!blocked && (
            <div className="mt-3">
              <NoteField
                label={BLOCK_COPY.reasonLabel}
                hint={BLOCK_COPY.reasonHint}
                value={reason}
                onChange={setReason}
                maxLength={BLOCK_REASON_MAX_LENGTH}
              />
            </div>
          )}
          {!isOnline && (
            <p className="mt-2 text-sm font-semibold">Sin conexión: no se puede guardar ahora.</p>
          )}
        </ConfirmPanel>
      ) : (
        <div className="flex flex-col items-start gap-1.5">
          <Button variant="line" size="sm" disabled={cannotUnblock} onClick={() => setAsking(true)}>
            <Ban aria-hidden="true" strokeWidth={ICON_STROKE} />
            {blocked ? BLOCK_COPY.unblockConfirm : BLOCK_COPY.confirm}
          </Button>
          {cannotUnblock && <p className="text-sm text-muted-foreground">{readOnlyWhy}</p>}
        </div>
      )}
    </section>
  );
}
