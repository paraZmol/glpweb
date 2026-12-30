import { Download } from 'lucide-react';
import { Button } from '@/components/common/button';
import { ICON_STROKE } from '@/lib/icons';
import { canOfferPublicInstall } from '@/lib/pwa/install-prompt';
import { useInstallKind, usePromptInstall } from '@/lib/pwa/use-install-prompt';

/**
 * "Instalar" in the public header (PLAN §11, 2026-12-30): only while the browser offers its own
 * install dialog, gone the moment the app is installed and never inside the installed app. Below
 * lg it sits in a container as wide as the room the header row leaves (public-header.tsx): with
 * room it says "Instalar", with less only the icon (its name says what it does), and with no room
 * at all (a small phone with a session, large system text) it steps aside rather than push the
 * menu off the screen; the account screen and the home card still offer it.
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
      className="@max-[7.25rem]:w-10 @max-[7.25rem]:px-0 @max-[2.5rem]:hidden"
      loading={isAsking}
      loadingLabel="Instalando…"
      onClick={() => void install()}
    >
      <Download aria-hidden="true" strokeWidth={ICON_STROKE} />
      <span className="@max-[7.25rem]:hidden">Instalar</span>
    </Button>
  );
}
