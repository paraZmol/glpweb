import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hasEditedForm, watchEditedForms } from './edited-forms';

/** Just enough of a field for `matches`: an Element whose tag decides. */
class FakeElement extends EventTarget {
  constructor(private readonly tag: string) {
    super();
  }
  matches(selector: string) {
    return selector.split(',').some((part) => part.trim() === this.tag);
  }
}

function fire(document: EventTarget, type: string, target: unknown) {
  const event = new Event(type);
  Object.defineProperty(event, 'target', { value: target });
  document.dispatchEvent(event);
}

describe('edited forms', () => {
  let document: EventTarget;
  let stop: () => void;
  const location = { pathname: '/cuenta' };

  beforeEach(() => {
    vi.stubGlobal('Element', FakeElement);
    vi.stubGlobal('window', { location });
    location.pathname = '/cuenta';
    document = new EventTarget();
    stop = watchEditedForms(document as unknown as Document);
    fire(document, 'submit', null); // start clean
  });
  afterEach(() => {
    stop();
    vi.unstubAllGlobals();
  });

  it('is clean until something is typed in a field', () => {
    expect(hasEditedForm()).toBe(false);
    fire(document, 'input', new FakeElement('input'));
    expect(hasEditedForm()).toBe(true);
  });

  it('ignores events of things that are not fields', () => {
    fire(document, 'input', new FakeElement('div'));
    expect(hasEditedForm()).toBe(false);
  });

  it('is clean again once the form is sent', () => {
    fire(document, 'change', new FakeElement('select'));
    fire(document, 'submit', new FakeElement('form'));
    expect(hasEditedForm()).toBe(false);
  });

  it('belongs to the screen where it was typed', () => {
    fire(document, 'input', new FakeElement('textarea'));
    location.pathname = '/inicio';
    expect(hasEditedForm()).toBe(false);
  });
});
