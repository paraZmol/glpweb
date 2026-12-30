import { Download } from 'lucide-react';
import { Button } from '@/components/common/button';
import { ICON_STROKE } from '@/lib/icons';
import { canShowHeaderInstall } from '@/lib/pwa/install-prompt';
import { useInstallAsk, useInstallKind, usePromptInstall } from '@/lib/pwa/use-install-prompt';

/** Marks the header button, so a card that leaves can hand it the focus. */
export const HEADER_INSTALL_ATTRIBUTE = 'data-header-install';

/**
 * "Instalar" in the public header (PLAN §11, 2026-12-30): only while the browser offers its own
 * install dialog, gone once the person accepts and never inside the installed app; it tells no
 * outcome (the cards do). Below lg it sits in a container as wide as the room the header row
 * leaves (public-header.tsx), and gives up in this order: the icon first, because the word is
 * what people understand (a lone download arrow reads as "download a file"); then the word, for
 * a 44 px icon; then everything, rather than push the menu off the screen. The phone menu always
 * carries "Instalar Hornilla" in words.
 */
export function HeaderInstallButton() {
  const kind = useInstallKind();
  const ask = useInstallAsk();
  const { install } = usePromptInstall();
  if (!canShowHeaderInstall(kind, ask)) return null;
  return (
    <Button
      {...{ [HEADER_INSTALL_ATTRIBUTE]: '' }}
      variant="line"
      size="sm"
      aria-label="Instalar Hornilla"
      className="@max-[7.25rem]:px-3 @max-[4.75rem]:w-11 @max-[4.75rem]:px-0 @max-[2.75rem]:hidden"
      onClick={() => void install()}
    >
      <Download
        aria-hidden="true"
        strokeWidth={ICON_STROKE}
        className="size-5 @max-[7.25rem]:hidden @max-[4.75rem]:block"
      />
      <span className="@max-[4.75rem]:hidden">Instalar</span>
    </Button>
  );
}
