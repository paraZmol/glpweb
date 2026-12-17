// Whether the person is in the middle of filling something in (PLAN 7.2): accepting a new
// version reloads the page, and a half-written form must not vanish without a warning. It
// watches typing in any field of the page, so no form has to register itself; sending the form
// or moving to another screen clears it (the edit belongs to the path where it was typed).

let editedPath: string | null = null;

const FIELD = 'input, textarea, select';

function onEdit(event: Event) {
  if (event.target instanceof Element && event.target.matches(FIELD)) {
    editedPath = window.location.pathname;
  }
}

function onSubmit() {
  editedPath = null;
}

/** Starts watching `target`; returns the function that stops. */
export function watchEditedForms(target: Document = document): () => void {
  target.addEventListener('input', onEdit, true);
  target.addEventListener('change', onEdit, true);
  target.addEventListener('submit', onSubmit, true);
  return () => {
    target.removeEventListener('input', onEdit, true);
    target.removeEventListener('change', onEdit, true);
    target.removeEventListener('submit', onSubmit, true);
  };
}

/** Something was typed on this screen and not sent. */
export function hasEditedForm(): boolean {
  return editedPath !== null && editedPath === window.location.pathname;
}
