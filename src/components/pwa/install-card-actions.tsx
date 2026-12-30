import { Download } from 'lucide-react';
import { Button } from '@/components/common/button';
import { ICON_STROKE } from '@/lib/icons';
import {
  dismissInstallHint,
  type InstallAsk,
  type InstallKind,
  resetInstallAsk,
} from '@/lib/pwa/install-prompt';
import { usePromptInstall } from '@/lib/pwa/use-install-prompt';
import { focusScreenTitle, hasAnswer, OPENING_LABEL, OutcomeActions } from './install-outcome';

// Driver: a secondary button of its ambient (2 px ink contour); the ink one is the shift's.
const DRIVER_LINE = 'h-14 rounded-lg border-2 border-foreground inset-ring-0';

function InstallButton({ isDriver }: { isDriver: boolean }) {
  const { isAsking, install } = usePromptInstall();
  return (
    <Button
      variant="line"
      size={isDriver ? 'lg' : 'md'}
      className={isDriver ? DRIVER_LINE : undefined}
      loading={isAsking}
      loadingLabel={OPENING_LABEL}
      onClick={() => void install()}
    >
      <Download aria-hidden="true" strokeWidth={ICON_STROKE} />
      Instalar
    </Button>
  );
}

/** "Ahora no" of the driver's offer, and "Entendido" of the iPhone steps: closed for good. */
function DriverClose({ kind }: { kind: InstallKind }) {
  return (
    <Button
      // On iPhone it is the only button: a contour, aligned with the steps, not a loose link.
      variant={kind === 'ios' ? 'line' : 'quiet'}
      size="lg"
      className={kind === 'ios' ? DRIVER_LINE : undefined}
      onClick={() => {
        dismissInstallHint();
        focusScreenTitle();
      }}
    >
      {kind === 'ios' ? 'Entendido' : 'Ahora no'}
    </Button>
  );
}

export function CardActions({
  kind,
  ask,
  isDriver,
}: {
  kind: InstallKind;
  ask: InstallAsk;
  isDriver: boolean;
}) {
  if (hasAnswer(ask)) {
    // "Ahora no" after a "no" closes the driver's card for good; the account panel never does.
    const close = (forGood: boolean) => {
      if (forGood && isDriver) dismissInstallHint();
      resetInstallAsk();
      focusScreenTitle();
    };
    return isDriver ? (
      <OutcomeActions ask={ask} onClose={close} size="lg" variant="line" className={DRIVER_LINE} />
    ) : (
      <OutcomeActions ask={ask} onClose={close} />
    );
  }
  const isOffering = kind === 'prompt' || ask === 'asking';
  return (
    <>
      {isOffering && <InstallButton isDriver={isDriver} />}
      {isDriver && <DriverClose kind={kind} />}
    </>
  );
}
