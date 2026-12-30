import { Download } from 'lucide-react';
import { Button } from '@/components/common/button';
import { ICON_STROKE } from '@/lib/icons';
import { canOfferPublicInstall } from '@/lib/pwa/install-prompt';
import { useInstallKind, usePromptInstall } from '@/lib/pwa/use-install-prompt';

/**
 * "Instalar" in the public header (PLAN §11, 2026-12-30): only while the browser offers its own
 * install dialog, gone the moment the app is installed and never inside the installed app. On a
 * phone only the icon fits beside "Ingresar" and the menu; its name says what it does.
 */
export function HeaderInstallButton() {
  const kind = useInstallKind();
  const { isAsking, install } = usePromptInstall();
  if (!canOfferPublicInstall(kind)) return null;
  return (
    <Button
      variant="line"
      size="sm"
      aria-label="Instalar Hornilla"
      className="max-sm:w-10 max-sm:px-0"
      loading={isAsking}
      loadingLabel="Instalando…"
      onClick={() => void install()}
    >
      <Download aria-hidden="true" strokeWidth={ICON_STROKE} />
      <span className="max-sm:hidden">Instalar</span>
    </Button>
  );
}
