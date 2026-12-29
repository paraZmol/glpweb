import { toast } from 'sonner';

// The driver sees one notice at a time (AppToaster). The receipt of a delivery is the one that
// matters most: what the door point says joins it as one notice, and a lesser notice (a new
// order) waits until it has gone instead of taking its place (field-tester 2026-12-29).

const ID = 'delivery-outcome';

type Said = { title: string | null; note: string | null };

let said: Said = { title: null, note: null };
let waiting: (() => void)[] = [];

function closed() {
  said = { title: null, note: null };
  const tell = waiting;
  waiting = [];
  tell.forEach((each) => each());
}

function show() {
  const options = { id: ID, onDismiss: closed, onAutoClose: closed };
  if (said.title) toast.success(said.title, { ...options, description: said.note ?? undefined });
  else if (said.note) toast.info(said.note, options);
}

/** "Entregado. Cobraste S/ …": the receipt, with what the door point said under it. */
export function tellDelivered(title: string): void {
  said = { ...said, title };
  show();
}

/** What became of the door point when its screen left (the GPS was still searching). */
export function tellDoorPointNote(note: string): void {
  said = { ...said, note };
  show();
}

/** Runs `tell` now, or once the receipt of a delivery has gone: it never replaces the receipt. */
export function afterDeliveryNotice(tell: () => void): void {
  if (said.title === null && said.note === null) tell();
  else waiting.push(tell);
}
