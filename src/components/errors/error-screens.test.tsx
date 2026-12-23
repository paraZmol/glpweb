import { afterEach, describe, expect, it } from 'vitest';
import { count, renderStatic, tags, textOf } from '../../../tests/support/render-static';
import { ErrorState } from '../common/state-views';
import { ServiceBusyError } from '../../domain/tenancy/errors';
import { noteSignedIn } from '../../lib/session-hint';
import { ErrorFrame } from './error-frame';
import { ForbiddenScreen } from './forbidden-screen';
import {
  BusyScreen,
  NewVersionScreen,
  OfflineScreen,
  PartFailedScreen,
  ServerErrorScreen,
} from './failure-screens';

const show = (screen: React.ReactElement) => renderStatic(<ErrorFrame>{screen}</ErrorFrame>);
const h1Of = (html: string) => textOf(html.match(/<h1\b.*?<\/h1>/s)?.[0] ?? '');

describe('403', () => {
  it.each([
    ['office', 'Esta parte es para la central de la distribuidora.', 'href="/inicio"'],
    ['driver', 'Esta parte es para el reparto de la distribuidora.', 'href="/inicio"'],
    ['platform', 'Esta parte es para el equipo de Hornilla.', 'href="/inicio"'],
    ['owners', 'Esta parte es solo para quien es titular de la distribuidora.', 'href="/central"'],
  ] as const)('says for whom the %s zone is and leads home', (audience, sentence, home) => {
    const html = show(
      <ForbiddenScreen
        audience={audience}
        homeArea={audience === 'owners' ? 'office' : 'customer'}
      />,
    );

    expect(h1Of(html)).toBe('Esta parte no es para tu cuenta.');
    expect(textOf(html)).toContain('Error 403');
    expect(textOf(html)).toContain(sentence);
    expect(html).toContain(home);
    expect(textOf(html)).toContain('Ir a mi inicio');
  });
});

describe('the failure screens', () => {
  it('500 offers retry and home, and never a technical word', () => {
    const text = textOf(show(<ServerErrorScreen />));

    expect(text).toContain('Error 500');
    expect(text).toContain('Reintentar');
    expect(text).toContain('Volver al inicio');
    expect(text).not.toMatch(/exception|stack|undefined|chunk|firebase/i);
  });

  it('a new version offers "Actualizar"', () => {
    const html = show(<NewVersionScreen />);

    expect(h1Of(html)).toBe('Hay una versión nueva de Hornilla.');
    expect(textOf(html)).toContain('Actualizar');
  });

  it('a part that did not arrive names both causes without asserting either', () => {
    const html = show(<PartFailedScreen />);

    expect(h1Of(html)).toBe('No pudimos abrir esta pantalla.');
    expect(textOf(html)).toContain('puede ser la señal o una versión nueva');
    expect(textOf(html)).toContain('Reintentar');
  });

  it('without a connection offers "Reintentar"', () => {
    const html = show(<OfflineScreen />);

    expect(h1Of(html)).toBe('Sin conexión.');
    expect(textOf(html)).toContain('Reintentar');
  });

  it('a busy service asks to wait a few minutes', () => {
    const text = textOf(show(<BusyScreen />));

    expect(text).toContain('Hornilla está muy ocupado ahora.');
    expect(text).toContain('Vuelve a intentar en unos minutos.');
  });

  it('every screen has one h1, one main landmark and the small symbol for a phone', () => {
    const screens = {
      server: <ServerErrorScreen />,
      version: <NewVersionScreen />,
      partFailed: <PartFailedScreen />,
      offline: <OfflineScreen />,
      busy: <BusyScreen />,
    };
    for (const screen of Object.values(screens)) {
      const html = show(screen);

      expect(count(html, /<h1\b/)).toBe(1);
      expect(count(html, /<main\b[^>]*id="contenido"/)).toBe(1);
      expect(tags(html, 'div').filter((tag) => tag.includes('lg:hidden'))).toHaveLength(1);
    }
  });
});

describe('the ways on of a failure screen (ux-reviewer, 2026-12-23)', () => {
  afterEach(() => noteSignedIn(false));

  it('leads a visitor to the front page', () => {
    const html = show(<PartFailedScreen />);

    expect(html).toContain('href="/"');
    expect(textOf(html)).toContain('Ir al inicio');
  });

  it('leads an account this tab saw signed in to its own home, never to the front page', () => {
    noteSignedIn(true);

    const html = show(<ServerErrorScreen />);

    expect(html).toContain('href="/app"');
    expect(textOf(html)).toContain('Ir a mi inicio');
    expect(textOf(html)).not.toContain('Volver al inicio');
  });

  it('the headline can take the focus, so it is not left on the page', () => {
    expect(tags(show(<NewVersionScreen />), 'h1')[0]).toContain('tabindex="-1"');
  });

  it('stacks the ways on a phone, and "Reintentar" keeps its busy width on a desktop', () => {
    const html = show(<ServerErrorScreen />);
    const [retry = '', ...others] = tags(html, 'button');
    const home = tags(html, 'a').find((tag) => tag.includes('href="/"')) ?? '';

    expect(others).toHaveLength(0);
    expect(retry).toContain('w-full sm:w-auto');
    expect(retry).toContain('sm:min-w-56');
    expect(home).toContain('w-full sm:w-auto');
  });

  it('only "Sin conexión" asks the offline strip to step aside', () => {
    expect(show(<OfflineScreen />)).toContain('data-offline-screen');
    expect(show(<PartFailedScreen />)).not.toContain('data-offline-screen');
  });
});

describe('ErrorState with a busy service', () => {
  it('replaces the generic words with the common ones', () => {
    const text = textOf(
      renderStatic(
        <ErrorState title="No pudimos cargar tus pedidos." error={new ServiceBusyError()} />,
      ),
    );

    expect(text).toContain('Hornilla está muy ocupado ahora.');
    expect(text).not.toContain('No pudimos cargar tus pedidos.');
  });

  it('keeps its own words for any other error', () => {
    const text = textOf(
      renderStatic(<ErrorState title="No pudimos cargar tus pedidos." error={new Error('x')} />),
    );

    expect(text).toContain('No pudimos cargar tus pedidos.');
  });
});
