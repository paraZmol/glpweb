import { useRef } from 'react';
import { HornillaLogo } from '@/components/brand/hornilla-logo';
import { DriverPanel } from '@/components/driver/driver-panel';
import { Panel } from '@/components/layout/page-header';
import { canShowInstallCard, type InstallKind } from '@/lib/pwa/install-prompt';
import {
  useInstallAsk,
  useInstallHintDismissed,
  useInstallKind,
} from '@/lib/pwa/use-install-prompt';
import { CardActions } from './install-card-actions';
import { outcomeCopy, useFocusOnAnswer } from './install-outcome';
import { IosSteps } from './ios-steps';

const COPY = {
  driver: {
    title: 'Instala Hornilla en tu celular.',
    text: 'La abres desde tu pantalla de inicio, a pantalla completa. Si falla la señal, ves lo último que se guardó.',
  },
  account: {
    title: 'Instala Hornilla',
    text: 'Ábrela desde tu pantalla de inicio, a pantalla completa. Si falla la señal, ves lo último que se guardó.',
  },
} as const;

function CardBody({ kind, isDriver }: { kind: InstallKind; isDriver: boolean }) {
  const ask = useInstallAsk();
  const copy = outcomeCopy(ask, isDriver ? COPY.driver : COPY.account);
  return (
    <>
      <div className="flex items-start gap-4">
        <HornillaLogo variant="symbol" size={40} className="mt-0.5" />
        <div role="status" className="min-w-0">
          <h2 className="text-xl font-bold">{copy.title}</h2>
          <p className="mt-1.5 text-muted-foreground">{copy.text}</p>
        </div>
      </div>
      {kind === 'ios' && <IosSteps />}
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <CardActions kind={kind} ask={ask} isDriver={isDriver} />
      </div>
    </>
  );
}

/**
 * Offers to install Hornilla (PLAN 7.1) where the device can: the browser's own dialog on
 * Android and desktop, the Share steps on iPhone and iPad, nothing elsewhere or once installed.
 * While the dialog is open and once answered it stays and says how it went (§11, 2026-12-30).
 * `driver`: on the driver's home, where it matters most; "Ahora no" closes it for good on this
 * device. `account`: a quiet panel in "Tu cuenta" for every role, never on its own and never
 * closed for good: the driver's way back to installing after "Ahora no".
 */
export function InstallCard({ place }: { place: 'driver' | 'account' }) {
  const kind = useInstallKind();
  const ask = useInstallAsk();
  const isDismissed = useInstallHintDismissed();
  const card = useRef<HTMLDivElement>(null);
  useFocusOnAnswer(card, ask);
  const isDriver = place === 'driver';
  if (!canShowInstallCard(kind, ask) || (isDriver && isDismissed)) return null;
  return (
    <div ref={card} className="contents">
      {isDriver ? (
        <DriverPanel label="Instalar Hornilla" className="max-w-2xl">
          <CardBody kind={kind} isDriver />
        </DriverPanel>
      ) : (
        <Panel>
          <CardBody kind={kind} isDriver={false} />
        </Panel>
      )}
    </div>
  );
}
