import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/common/button';
import { ConfirmPanel } from '@/components/common/confirm-panel';
import { InlineAlert } from '@/components/common/inline-alert';
import { CustomerBlockError } from '@/domain/customers/blocking';
import { DEFAULT_TIMEZONE } from '@/domain/tenancy/constants';
import {
  type BlockedAccount,
  type OfficeActor,
  unblockAccount,
} from '@/features/customers/block-actions';
import { BLOCK_COPY, describeBlockError } from '@/features/customers/block-messages';
import { formatDate } from '@/lib/format-date';
import { useAsyncAction } from '@/lib/use-async-action';
import { useOnlineStatus } from '@/lib/use-online-status';

type BlockedAccountRowProps = {
  distributorId: string;
  account: BlockedAccount;
  actor: OfficeActor;
  /** False when the distributor is read-only: the list is shown, nobody is unblocked. */
  canWrite: boolean;
  onUnblocked: () => void;
};

/** One blocked account: who (from the contact of its order), why, since when, and "Desbloquear". */
export function BlockedAccountRow({
  distributorId,
  account,
  actor,
  canWrite,
  onUnblocked,
}: BlockedAccountRowProps) {
  const { block, contact } = account;
  const [isAsking, setAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const isOnline = useOnlineStatus();
  const { isRunning, run } = useAsyncAction();

  const confirm = () =>
    void run(async () => {
      setProblem(null);
      try {
        await unblockAccount(distributorId, block.customerUid, actor, canWrite);
        toast.success(BLOCK_COPY.unblocked);
        onUnblocked();
      } catch (error) {
        setProblem(describeBlockError(error));
        setAsking(false);
      }
    });

  return (
    <li className="flex flex-col gap-3 py-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-lg font-bold wrap-anywhere">
            {contact?.customerName ?? BLOCK_COPY.deletedAccount}
          </p>
          <p className="text-sm text-muted-foreground tabular-nums">
            Bloqueada el {formatDate(block.blockedAt, DEFAULT_TIMEZONE)}
          </p>
          <p className="mt-1 text-sm wrap-anywhere">
            {block.reason ?? <span className="text-muted-foreground">Sin motivo anotado.</span>}
          </p>
        </div>
        {!isAsking && (
          <div className="flex flex-col items-start gap-1.5">
            <Button variant="line" size="sm" disabled={!canWrite} onClick={() => setAsking(true)}>
              {BLOCK_COPY.unblockConfirm}
              <span className="sr-only">
                {' '}
                a {contact?.customerName ?? BLOCK_COPY.deletedAccount}
              </span>
            </Button>
            {!canWrite && (
              <p className="max-w-64 text-sm text-muted-foreground">
                {describeBlockError(new CustomerBlockError('readOnly'))}
              </p>
            )}
          </div>
        )}
      </div>
      {problem && <InlineAlert tone="error">{problem}</InlineAlert>}
      {isAsking && (
        <ConfirmPanel
          title={BLOCK_COPY.unblockQuestion}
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
                {BLOCK_COPY.unblockConfirm}
              </Button>
            </>
          }
        >
          <p className="mt-1 text-sm text-muted-foreground">{BLOCK_COPY.unblockEffect}</p>
          {!isOnline && (
            <p className="mt-2 text-sm font-semibold">Sin conexión: no se puede guardar ahora.</p>
          )}
        </ConfirmPanel>
      )}
    </li>
  );
}
