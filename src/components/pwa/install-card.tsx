import { Download, Ellipsis, Share, SquarePlus } from 'lucide-react';
import { useState } from 'react';
import { HornillaLogo } from '@/components/brand/hornilla-logo';
import { Button } from '@/components/common/button';
import { DriverPanel } from '@/components/driver/driver-panel';
import { Panel } from '@/components/layout/page-header';
import { ICON_STROKE } from '@/lib/icons';
import {
  canOfferInstall,
  dismissInstallHint,
  type InstallKind,
  promptInstall,
} from '@/lib/pwa/install-prompt';
import { useInstallHintDismissed, useInstallKind } from '@/lib/pwa/use-install-prompt';

const GLYPH = 'inline size-[1.1em] align-[-0.2em]';

/**
 * iPhone and iPad have no install button for a page: the person adds it from Share by hand.
 * One short line per step; where newer Safari hides Share goes below, apart.
 */
function IosSteps() {
  return (
    <>
      <ol className="mt-4 flex list-decimal flex-col gap-2 pl-6 marker:font-heading marker:font-bold">
        <li>
          Toca <strong>Compartir</strong>{' '}
          <Share aria-hidden="true" className={GLYPH} strokeWidth={ICON_STROKE} />.
        </li>
        <li>
          Elige <strong>Agregar a inicio</strong>{' '}
          <SquarePlus aria-hidden="true" className={GLYPH} strokeWidth={ICON_STROKE} />.
        </li>
      </ol>
      <p className="mt-2 text-muted-foreground">
        ¿No ves Compartir? Está en{' '}
        <span className="whitespace-nowrap">
          <Ellipsis aria-hidden="true" className={GLYPH} strokeWidth={ICON_STROKE} /> Más.
        </span>
      </p>
    </>
  );
}

function InstallButton({ isDriver }: { isDriver: boolean }) {
  const [isAsking, setAsking] = useState(false);
  const install = async () => {
    setAsking(true);
    try {
      await promptInstall();
    } finally {
      setAsking(false);
    }
  };
  return (
    <Button
      variant="line"
      size={isDriver ? 'lg' : 'md'}
      // Driver: a secondary button of its ambient (2 px ink contour); the ink one is the shift's.
      className={isDriver ? 'h-14 rounded-lg border-2 border-foreground inset-ring-0' : undefined}
      loading={isAsking}
      loadingLabel="Instalando…"
      onClick={() => void install()}
    >
      <Download aria-hidden="true" strokeWidth={ICON_STROKE} />
      Instalar
    </Button>
  );
}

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
  const copy = isDriver ? COPY.driver : COPY.account;
  return (
    <>
      <div className="flex items-start gap-4">
        <HornillaLogo variant="symbol" size={40} className="mt-0.5" />
        <div className="min-w-0">
          <h2 className="text-xl font-bold">{copy.title}</h2>
          <p className="mt-1.5 text-muted-foreground">{copy.text}</p>
        </div>
      </div>
      {kind === 'ios' && <IosSteps />}
      <div className="mt-5 flex flex-wrap items-center gap-3">
        {kind === 'prompt' && <InstallButton isDriver={isDriver} />}
        {isDriver && (
          <Button
            // On iPhone it is the only button: a contour, aligned with the steps, not a loose link.
            variant={kind === 'ios' ? 'line' : 'quiet'}
            size="lg"
            className={
              kind === 'ios' ? 'h-14 rounded-lg border-2 border-foreground inset-ring-0' : undefined
            }
            onClick={dismissInstallHint}
          >
            {kind === 'ios' ? 'Entendido' : 'Ahora no'}
          </Button>
        )}
      </div>
    </>
  );
}

/**
 * Offers to install Hornilla (PLAN 7.1) where the device can: the browser's own dialog on
 * Android and desktop, the Share steps on iPhone and iPad, nothing elsewhere or once installed.
 * `driver`: on the driver's home, where it matters most; "Ahora no" closes it for good on this
 * device. `account`: a quiet panel in "Tu cuenta" for every role, never on its own and never
 * closed for good: the driver's way back to installing after "Ahora no".
 */
export function InstallCard({ place }: { place: 'driver' | 'account' }) {
  const kind = useInstallKind();
  const isDismissed = useInstallHintDismissed();
  const isDriver = place === 'driver';
  if (!canOfferInstall(kind) || (isDriver && isDismissed)) return null;
  return isDriver ? (
    <DriverPanel label="Instalar Hornilla" className="max-w-2xl">
      <CardBody kind={kind} isDriver />
    </DriverPanel>
  ) : (
    <Panel>
      <CardBody kind={kind} isDriver={false} />
    </Panel>
  );
}
