import { Download } from 'lucide-react';
import { AnimatePresence, useReducedMotion } from 'motion/react';
import * as m from 'motion/react-m';
import { useId } from 'react';
import { HornillaLogo } from '@/components/brand/hornilla-logo';
import { Button } from '@/components/common/button';
import { ICON_STROKE } from '@/lib/icons';
import { cardPresenceVariants } from '@/lib/motion';
import { canOfferHomeInstall, dismissInstallHint } from '@/lib/pwa/install-prompt';
import {
  useInstallHintDismissed,
  useInstallKind,
  usePromptInstall,
} from '@/lib/pwa/use-install-prompt';
import { cn } from '@/lib/utils';

const SYMBOL_PX = 36;

/**
 * The install offer of the home (PLAN §11, 2026-12-30): a quiet card in the flow under the
 * search, never floating over anything. It shows only while the browser offers its own dialog,
 * leaves without a reload once the app is installed, and "Ahora no" closes it for good on this
 * device (the same mark as the driver's card). The header button stays for whoever changes
 * their mind.
 */
export function HomeInstallCard({ className }: { className?: string }) {
  const kind = useInstallKind();
  const isDismissed = useInstallHintDismissed();
  const isReduced = useReducedMotion() ?? false;
  const { isAsking, install } = usePromptInstall();
  const titleId = useId();
  return (
    <AnimatePresence initial={false}>
      {canOfferHomeInstall(kind, isDismissed) && (
        <m.section
          aria-labelledby={titleId}
          className={cn(
            'flex flex-col gap-4 rounded-xl bg-card p-5 shadow-card sm:flex-row sm:items-center sm:justify-between lg:px-7',
            className,
          )}
          {...cardPresenceVariants(isReduced)}
        >
          <div className="flex items-start gap-4 sm:items-center">
            <HornillaLogo variant="symbol" size={SYMBOL_PX} className="shrink-0" />
            <div className="min-w-0">
              <h2 id={titleId} className="text-xl font-bold">
                Instala Hornilla.
              </h2>
              <p className="mt-1 text-muted-foreground">
                Ábrela desde tu pantalla de inicio, sin buscar la página.
              </p>
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-3 max-sm:pl-13">
            <Button
              variant="line"
              loading={isAsking}
              loadingLabel="Instalando…"
              onClick={() => void install()}
            >
              <Download aria-hidden="true" strokeWidth={ICON_STROKE} />
              Instalar
            </Button>
            <Button variant="quiet" onClick={dismissInstallHint}>
              Ahora no
            </Button>
          </div>
        </m.section>
      )}
    </AnimatePresence>
  );
}
