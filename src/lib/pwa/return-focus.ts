import { lastEditedField } from './edited-forms';

/**
 * Gives the focus back when the button that held it goes away ("Seguir editando", "Después"):
 * to the field the person was editing if it is still on screen, otherwise to the heading of the
 * screen, or to the main content. Without it the keyboard and the screen reader start over.
 */
export function returnFocusToWork(): void {
  const field = lastEditedField();
  if (field) {
    field.focus();
    return;
  }
  const target =
    document.querySelector<HTMLElement>('#contenido h1') ?? document.getElementById('contenido');
  if (!target) return;
  if (!target.hasAttribute('tabindex')) target.tabIndex = -1;
  target.focus({ preventScroll: true });
}
