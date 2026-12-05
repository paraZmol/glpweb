import { describe, expect, it } from 'vitest';
import { renderStatic, textOf } from '../../../tests/support/render-static';
import { NoteField } from './note-field';
import {
  PhoneOrderInformed,
  PhoneOrderIntro,
  PhoneOrderOutside,
  PhoneOrderTotalNotice,
} from './phone-order-notices';

describe('the notices of the phone order screen', () => {
  it('shows the notice with the distributor and the script closed in a details', () => {
    const out = renderStatic(<PhoneOrderIntro name="Gas Demo Norte" phone="900000000" />);

    expect(textOf(out)).toContain('Los ven Gas Demo Norte y el repartidor.');
    expect(out).toContain('<details');
    expect(out).not.toContain('<details open');
    expect(textOf(out)).toContain('Guion para la llamada');
  });

  it('offers an unticked box and shows its error in its own field', () => {
    const out = renderStatic(
      <PhoneOrderInformed checked={false} error="Falta." onChange={() => {}} />,
    );

    expect(textOf(out)).toContain('Ya le avisé a la persona que sus datos se anotan.');
    expect(out).not.toMatch(/<input[^>]*\schecked=/);
    expect(out).toMatch(/<input[^>]*aria-invalid="true"/);
    expect(textOf(out)).toContain('Anota solo lo necesario para entregar.');
  });

  it('tells the total and the estimate, and says nothing without a time', () => {
    const shown = renderStatic(
      <PhoneOrderTotalNotice total="S/ 96.00" minutes={9} name="Gas Demo Norte" />,
    );
    const hidden = renderStatic(
      <PhoneOrderTotalNotice total="S/ 96.00" minutes={null} name="Gas Demo Norte" />,
    );

    expect(textOf(shown)).toContain('el total (S/ 96.00) y que los 9 minutos son un estimado');
    expect(textOf(hidden)).not.toContain('estimado');
  });

  it('warns about the price outside the zone', () => {
    expect(textOf(renderStatic(<PhoneOrderOutside />))).toContain(
      'no cobres nada aparte que no se haya dicho.',
    );
  });

  it('links the note of an order to the notice of who reads it', () => {
    const out = renderStatic(
      <NoteField label="Nota" value="" onChange={() => {}} maxLength={200} readers />,
    );
    const describedBy = /aria-describedby="([^"]+)"/.exec(out)?.[1] ?? '';
    const readersId = describedBy.split(' ')[0] ?? '';

    expect(out).toContain(`id="${readersId}"`);
    expect(textOf(out)).toContain('El cliente y quien lleve el pedido pueden leer esta nota.');
  });
});
