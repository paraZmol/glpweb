import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  declareUnsavedWork,
  hasUnsavedWork,
  lastEditedField,
  watchEditedForms,
} from './edited-forms';

/** Just enough of an element: `matches` by tag, and a place in a form. */
class FakeElement extends EventTarget {
  isConnected = true;
  value = '';
  type = 'text';
  checked = false;
  form: FakeForm | null = null;
  constructor(private readonly tag: string) {
    super();
  }
  matches(selector: string) {
    return selector.split(',').some((part) => part.trim() === this.tag);
  }
  closest() {
    return this.form;
  }
}

/** A form whose refusal message the test switches on and off. */
class FakeForm extends FakeElement {
  isRefusing = false;
  constructor() {
    super('form');
  }
  contains(element: FakeElement) {
    return element.form === this;
  }
  querySelector() {
    return this.isRefusing ? new FakeElement('p') : null;
  }
}

describe('unsaved work', () => {
  let document: EventTarget;
  let stop: () => void;
  const navigator = { onLine: true };

  const fire = (type: string, target: unknown) => {
    const event = new Event(type);
    Object.defineProperty(event, 'target', { value: target });
    document.dispatchEvent(event);
  };
  /** A field the person focuses and types `text` into. */
  const typeInto = (field: FakeElement, text: string) => {
    fire('focusin', field);
    field.value = text;
    fire('input', field);
  };
  const fieldIn = (form: FakeForm, tag = 'input') => Object.assign(new FakeElement(tag), { form });

  beforeEach(() => {
    vi.stubGlobal('Element', FakeElement);
    vi.stubGlobal('navigator', navigator);
    navigator.onLine = true;
    document = new EventTarget();
    stop = watchEditedForms(document as unknown as Document);
  });
  afterEach(() => {
    stop();
    vi.unstubAllGlobals();
  });

  it('is clean until something is typed in a field', () => {
    const field = new FakeElement('input');
    expect(hasUnsavedWork()).toBe(false);
    typeInto(field, '-12.0464');
    expect(hasUnsavedWork()).toBe(true);
    field.isConnected = false;
  });

  it('ignores events of things that are not fields', () => {
    typeInto(new FakeElement('div'), 'texto');
    expect(hasUnsavedWork()).toBe(false);
  });

  it('is clean once the form took what was sent', () => {
    const form = new FakeForm();
    const field = fieldIn(form, 'textarea');
    typeInto(field, 'Puerta verde');
    fire('submit', form);
    expect(hasUnsavedWork()).toBe(false);
  });

  it('still holds the text when the form refused it', () => {
    const form = new FakeForm();
    const field = fieldIn(form);
    typeInto(field, '-12.0464');
    fire('submit', form);
    form.isRefusing = true;
    expect(hasUnsavedWork()).toBe(true);
    field.isConnected = false;
  });

  it('still holds the text when it was sent without a connection', () => {
    const form = new FakeForm();
    const field = fieldIn(form);
    typeInto(field, 'Ana');
    navigator.onLine = false;
    fire('submit', form);
    expect(hasUnsavedWork()).toBe(true);
    field.isConnected = false;
  });

  it('holds new text typed after a send that was taken', () => {
    const form = new FakeForm();
    const field = fieldIn(form);
    typeInto(field, 'Ana');
    fire('submit', form);
    typeInto(field, 'Ana María');
    expect(hasUnsavedWork()).toBe(true);
    field.isConnected = false;
  });

  it('is clean when the field went back to what it had, or was emptied by its form', () => {
    const field = new FakeElement('input');
    field.value = 'Ana';
    typeInto(field, 'Ana María');
    field.value = 'Ana';
    expect(hasUnsavedWork()).toBe(false);
    const other = new FakeElement('input');
    typeInto(other, 'Calle 5');
    other.value = '';
    expect(hasUnsavedWork()).toBe(false);
  });

  it('is clean once the field left the screen (another screen, a panel closed)', () => {
    const field = new FakeElement('input');
    typeInto(field, 'Calle 5');
    field.isConnected = false;
    expect(hasUnsavedWork()).toBe(false);
  });

  it('counts a box that was ticked, by its state and not by its value', () => {
    const box = Object.assign(new FakeElement('input'), { type: 'checkbox', value: 'on' });
    fire('focusin', box);
    box.checked = true;
    fire('change', box);
    expect(hasUnsavedWork()).toBe(true);
    box.checked = false;
    expect(hasUnsavedWork()).toBe(false);
  });

  it('holds the work a screen declares until it withdraws it', () => {
    const withdraw = declareUnsavedWork();
    expect(hasUnsavedWork()).toBe(true);
    withdraw();
    expect(hasUnsavedWork()).toBe(false);
  });

  it('gives back the field edited last that still holds unsent work', () => {
    const first = new FakeElement('input');
    const second = new FakeElement('input');
    typeInto(first, 'Ana');
    typeInto(second, 'Calle 5');
    typeInto(first, 'Ana María');
    expect(lastEditedField()).toBe(first);
    first.isConnected = false;
    expect(lastEditedField()).toBe(second);
    second.isConnected = false;
    expect(lastEditedField()).toBeNull();
  });
});
