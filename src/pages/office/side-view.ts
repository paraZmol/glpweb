/** What is open beside the board of orders: one of them, the form of a call, or nothing. */
export type SideView = { kind: 'order'; id: string } | { kind: 'phone' } | null;

/** What the open step of the history says is on the right, distrusting what it holds. */
export function viewOf(value: unknown): SideView {
  if (typeof value !== 'object' || value === null) return null;
  const { kind, id } = value as { kind?: unknown; id?: unknown };
  if (kind === 'phone') return { kind };
  return kind === 'order' && typeof id === 'string' ? { kind, id } : null;
}
