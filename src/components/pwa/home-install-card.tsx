import { Download } from 'lucide-react';
import { AnimatePresence, useReducedMotion } from 'motion/react';
import * as m from 'motion/react-m';
import { useRef } from 'react';
import { HornillaLogo } from '@/components/brand/hornilla-logo';
import { Button } from '@/components/common/button';
import { ICON_STROKE } from '@/lib/icons';
import { cardPresenceVariants } from '@/lib/motion';
import {
  canOfferHomeInstall,
  dismissInstallHint,
  type InstallAsk,
  resetInstallAsk,
} from '@/lib/pwa/install-prompt';
import {
  useInstallAsk,
  useInstallHintDismissed,
  useInstallKind,
  usePromptInstall,
} from '@/lib/pwa/use-install-prompt';
import { cn } from '@/lib/utils';
import { HEADER_INSTALL_ATTRIBUTE } from './header-install-button';
import {
  hasAnswer,
  OPENING_LABEL,
  OutcomeActions,
  outcomeCopy,
  useFocusOnAnswer,
} from './install-outcome';

const SYMBOL_PX = 36;
const OWN_COPY = {
  title: 'Instala Hornilla.',
  text: 'Pon el ícono de Hornilla en tu pantalla y entra con un toque. Es gratis.',
};

/**
 * Where the focus goes once the card leaves: the header's "Instalar" if it is on screen, or the
 * first link of the next section (`nextSectionId`). Never the body.
 */
function focusAfterClose(nextSectionId: string): void {
  const header = document.querySelector<HTMLElement>(`[${HEADER_INSTALL_ATTRIBUTE}]`);
  if (header?.checkVisibility?.()) return header.focus();
  document.getElementById(nextSectionId)?.querySelector<HTMLElement>('a[href]')?.focus();
}

function Actions({ ask, onClose }: { ask: InstallAsk; onClose: (forGood: boolean) => void }) {
  const { isAsking, install } = usePromptInstall();
  if (hasAnswer(ask)) return <OutcomeActions ask={ask} onClose={onClose} />;
  return (
    <>
      {/* Ink: it reads in the sun without competing with "Buscar", the one primary. */}
      <Button
        variant="ink"
        loading={isAsking}
        loadingLabel={OPENING_LABEL}
        onClick={() => void install()}
      >
        <Download aria-hidden="true" strokeWidth={ICON_STROKE} />
        Instalar
      </Button>
      <Button variant="quiet" onClick={() => onClose(true)}>
        Ahora no
      </Button>
    </>
  );
}

/**
 * The install offer of the home (PLAN §11, 2026-12-30): a quiet card in the flow under the
 * search, never floating over anything. It shows while the browser offers its own dialog, stays
 * while that dialog is open and says how it went ("Listo." / "No se instaló."). "Ahora no" closes
 * it for good on this device (the same mark as the driver's card); the header button stays.
 */
export function HomeInstallCard({
  nextSectionId,
  className,
}: {
  nextSectionId: string;
  className?: string;
}) {
  const kind = useInstallKind();
  const ask = useInstallAsk();
  const isDismissed = useInstallHintDismissed();
  const isReduced = useReducedMotion() ?? false;
  const card = useRef<HTMLElement>(null);
  useFocusOnAnswer(card, ask);
  const copy = outcomeCopy(ask, OWN_COPY);
  const close = (forGood: boolean) => {
    if (forGood) dismissInstallHint();
    resetInstallAsk();
    focusAfterClose(nextSectionId);
  };
  return (
    <AnimatePresence initial={false}>
      {canOfferHomeInstall(kind, isDismissed, ask) && (
        <m.section
          ref={card}
          aria-label={OWN_COPY.title}
          className={cn(
            'flex flex-col gap-4 rounded-xl bg-card p-5 shadow-card sm:flex-row sm:items-center sm:justify-between lg:px-7',
            className,
          )}
          {...cardPresenceVariants(isReduced)}
        >
          <div className="flex items-start gap-4 sm:items-center">
            <HornillaLogo variant="symbol" size={SYMBOL_PX} className="shrink-0" />
            <div role="status" className="min-w-0">
              <h2 className="text-xl font-bold">{copy.title}</h2>
              <p className="mt-1 text-muted-foreground">{copy.text}</p>
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-3 max-sm:pl-13">
            <Actions ask={ask} onClose={close} />
          </div>
        </m.section>
      )}
    </AnimatePresence>
  );
}
