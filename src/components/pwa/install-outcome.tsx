import { type RefObject, useEffect } from 'react';
import { Button, type ButtonSize, type ButtonVariant } from '@/components/common/button';
import type { InstallAsk } from '@/lib/pwa/install-prompt';

/** What an install card says while the browser's dialog is open and once it was answered. */
const OUTCOME = {
  accepted: {
    title: 'Listo.',
    text: 'Busca el ícono de Hornilla entre tus aplicaciones. Puede tardar un momento.',
  },
  dismissed: {
    title: 'No se instaló.',
    text: 'Para intentarlo otra vez, vuelve a cargar la página.',
  },
} as const;

const ASKING_TEXT = 'En la ventana que apareció, toca «Instalar».';

/** While the dialog opens, the install button of a card says this. */
export const OPENING_LABEL = 'Abriendo…';

type Copy = { title: string; text: string };

/** The card's own words while it offers; what happened once the person was asked. */
export function outcomeCopy(ask: InstallAsk, own: Copy): Copy {
  if (ask === 'asking') return { title: own.title, text: ASKING_TEXT };
  if (ask === 'idle') return own;
  return OUTCOME[ask];
}

export const hasAnswer = (ask: InstallAsk): ask is 'accepted' | 'dismissed' =>
  ask === 'accepted' || ask === 'dismissed';

type ActionsProps = {
  ask: 'accepted' | 'dismissed';
  /**
   * Closes the card: `forGood` for "Ahora no" (the place decides what that means), not for
   * "Entendido". The card stops telling the outcome either way.
   */
  onClose: (forGood: boolean) => void;
  size?: ButtonSize;
  variant?: ButtonVariant;
  className?: string;
};

/**
 * The buttons after an answer: "Entendido" once installed; "Cargar de nuevo" (the browser offers
 * again after a reload; nothing is saved) and "Ahora no" after a "no".
 */
export function OutcomeActions({ ask, onClose, size, variant = 'ink', className }: ActionsProps) {
  if (ask === 'accepted') {
    return (
      <Button variant={variant} size={size} className={className} onClick={() => onClose(false)}>
        Entendido
      </Button>
    );
  }
  return (
    <>
      <Button
        variant={variant}
        size={size}
        className={className}
        onClick={() => window.location.reload()}
      >
        Cargar de nuevo
      </Button>
      <Button variant="quiet" size={size} onClick={() => onClose(true)}>
        Ahora no
      </Button>
    </>
  );
}

/**
 * When the dialog closes, the button that opened it is gone: the focus goes to the first answer
 * button of the card, unless the person already moved it somewhere else.
 */
export function useFocusOnAnswer(card: RefObject<HTMLElement | null>, ask: InstallAsk): void {
  useEffect(() => {
    const element = card.current;
    if (!element || !hasAnswer(ask)) return;
    const active = document.activeElement;
    if (active && active !== document.body && !element.contains(active)) return;
    element.querySelector<HTMLElement>('button')?.focus();
  }, [card, ask]);
}

/**
 * A card of the app that closes (`/cuenta`, `/reparto`) hands the focus to the title of its
 * screen, never to the body: the next Tab goes on from the top of the screen the person is on.
 */
export function focusScreenTitle(): void {
  const title = document.querySelector<HTMLElement>('#contenido h1');
  if (!title) return;
  title.tabIndex = -1;
  title.focus({ preventScroll: true });
}
