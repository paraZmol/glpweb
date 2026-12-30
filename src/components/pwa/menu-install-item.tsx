import { Download } from 'lucide-react';
import { ICON_STROKE } from '@/lib/icons';
import { canOfferPublicInstall } from '@/lib/pwa/install-prompt';
import { useInstallKind, usePromptInstall } from '@/lib/pwa/use-install-prompt';

/**
 * "Instalar Hornilla" in words, last in the phone menu (PLAN §11, 2026-12-30), only while the
 * browser offers its own dialog: the way that is always there when the header row has no room
 * for the button (a small phone with a session, large system text).
 */
export function MenuInstallItem({ onChosen }: { onChosen: () => void }) {
  const kind = useInstallKind();
  const { install } = usePromptInstall();
  if (!canOfferPublicInstall(kind)) return null;
  return (
    <div className="mt-2 border-t border-border pt-2">
      <button
        type="button"
        onClick={() => {
          onChosen();
          void install();
        }}
        className="flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left font-heading text-lg font-bold hover:bg-muted"
      >
        <Download aria-hidden="true" strokeWidth={ICON_STROKE} className="size-5 shrink-0" />
        Instalar Hornilla
      </button>
    </div>
  );
}
