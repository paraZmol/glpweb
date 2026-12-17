// Whether the person is in the middle of filling something in (PLAN 7.2): accepting a new
// version reloads the page, and work not yet sent must not vanish without a warning.
// Typed fields are watched on their own, so no form has to register itself: a field holds
// unsent work while it is still on screen and its value is neither the one it had when the
// person started on it nor one its form sent and accepted. Work done without typing (+/−
// buttons, choices by button, a point on the map) is declared by its screen: `useUnsavedWork`.

type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

const FIELD = 'input, textarea, select';
/** How a form of the app says it refused what was sent (`TextField`, `InlineAlert`). */
const REFUSAL = '[aria-invalid="true"], [role="alert"]';

/** What each field held before the person changed it. */
const startValues = new WeakMap<Field, string>();
/** What each field held when its form was last sent with a connection. */
const sentValues = new WeakMap<Field, string>();
const editedFields = new Set<Field>();
const declaredWork = new Set<symbol>();

function fieldOf(event: Event): Field | null {
  const target = event.target;
  return target instanceof Element && target.matches(FIELD) ? (target as Field) : null;
}

function valueOf(field: Field): string {
  const isToggle = field.type === 'checkbox' || field.type === 'radio';
  return isToggle ? String((field as HTMLInputElement).checked) : field.value;
}

function onFocus(event: Event) {
  const field = fieldOf(event);
  if (field && !startValues.has(field)) startValues.set(field, valueOf(field));
}

function onEdit(event: Event) {
  const field = fieldOf(event);
  if (!field) return;
  // Kept in the order of the last edit: the newest is where the person was working.
  editedFields.delete(field);
  editedFields.add(field);
}

function onSubmit(event: Event) {
  // Every form of the app needs the server: sent without a connection, nothing was kept.
  if (!navigator.onLine || !(event.target instanceof Element)) return;
  for (const field of editedFields) {
    if (event.target.contains(field)) sentValues.set(field, valueOf(field));
  }
}

function holdsUnsentWork(field: Field): boolean {
  if (!field.isConnected) {
    // Its screen or its panel closed: what it held went with it, or was saved.
    editedFields.delete(field);
    return false;
  }
  const value = valueOf(field);
  if (value === (startValues.get(field) ?? '')) return false;
  const wasAccepted =
    sentValues.get(field) === value && !field.closest('form')?.querySelector(REFUSAL);
  return !wasAccepted;
}

/** Starts watching `target`; returns the function that stops. */
export function watchEditedForms(target: Document = document): () => void {
  const listeners: [string, (event: Event) => void][] = [
    ['focusin', onFocus],
    ['input', onEdit],
    ['change', onEdit],
    ['submit', onSubmit],
  ];
  for (const [type, listener] of listeners) target.addEventListener(type, listener, true);
  return () => {
    for (const [type, listener] of listeners) target.removeEventListener(type, listener, true);
  };
}

/** A screen holds work that no field shows; returns the function that withdraws it. */
export function declareUnsavedWork(): () => void {
  const token = Symbol('unsaved work');
  declaredWork.add(token);
  return () => {
    declaredWork.delete(token);
  };
}

/** Something on screen was typed or chosen and not sent yet. */
export function hasUnsavedWork(): boolean {
  return declaredWork.size > 0 || [...editedFields].some(holdsUnsentWork);
}

/** The field the person edited last that still holds unsent work, to give the focus back to. */
export function lastEditedField(): HTMLElement | null {
  const pending = [...editedFields].filter(holdsUnsentWork);
  return (pending.at(-1) as HTMLElement | undefined) ?? null;
}
