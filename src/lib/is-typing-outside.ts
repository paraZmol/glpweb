const TEXT_INPUTS = new Set(['text', 'search', 'tel', 'email', 'url', 'number', 'password']);

/**
 * Whether the person is writing in a field outside `area` (the number pad is likely open). What
 * arrives late inside `area` (a GPS answer) must then neither move the screen nor take the focus.
 */
export function isTypingOutside(area: Element | null): boolean {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || area?.contains(active)) return false;
  if (active.isContentEditable || active instanceof HTMLTextAreaElement) return true;
  return active instanceof HTMLInputElement && TEXT_INPUTS.has(active.type);
}
