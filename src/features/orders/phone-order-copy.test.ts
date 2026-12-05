import { describe, expect, it } from 'vitest';
import {
  PHONE_FIELDS_NOTICE,
  PHONE_INFORMED_LABEL,
  phoneNotice,
  phoneScript,
  phoneTotalNotice,
} from './phone-order-copy';

describe('the notices of the phone order', () => {
  it('names the distributor in the notice read to the caller', () => {
    expect(phoneNotice('Gas Demo Norte')).toBe(
      'Antes de anotar, avisa a quien llama: «Voy a anotar tu nombre, tu celular y tu dirección para entregarte el pedido. Los ven Gas Demo Norte y el repartidor. Si quieres corregirlos o que los borremos, pídelo a Gas Demo Norte.»',
    );
  });

  it('tells the total, the estimate and who is paid', () => {
    expect(phoneTotalNotice('S/ 96.00', 12, 'Gas Demo Norte')).toBe(
      'Dile a quien llama el total (S/ 96.00) y que los 12 minutos son un estimado. Paga al recibir, a Gas Demo Norte.',
    );
  });

  it('keeps the fixed texts and the four lines of the script', () => {
    expect(PHONE_INFORMED_LABEL).toBe('Ya le avisé a la persona que sus datos se anotan.');
    expect(PHONE_FIELDS_NOTICE).toContain('No escribas DNI, correo ni datos de otras personas.');
    expect(phoneScript('Gas Demo Norte', '900000000')).toHaveLength(4);
  });
});
