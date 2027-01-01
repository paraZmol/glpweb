import { Ellipsis, Share, SquarePlus } from 'lucide-react';
import { ICON_STROKE } from '@/lib/icons';

const GLYPH = 'inline size-[1.1em] align-[-0.2em]';

/**
 * iPhone and iPad have no install button for a page: the person adds it from Share by hand.
 * One short line per step; where newer Safari hides Share goes below, apart.
 */
export function IosSteps() {
  return (
    <>
      <ol className="mt-4 flex list-decimal flex-col gap-2 pl-6 marker:font-heading marker:font-bold">
        <li>
          Toca <strong>Compartir</strong>{' '}
          <Share aria-hidden="true" className={GLYPH} strokeWidth={ICON_STROKE} />.
        </li>
        <li>
          Elige <strong>Agregar a inicio</strong>{' '}
          <SquarePlus aria-hidden="true" className={GLYPH} strokeWidth={ICON_STROKE} />.
        </li>
      </ol>
      <p className="mt-2 text-muted-foreground">
        ¿No ves Compartir? Está en{' '}
        <span className="whitespace-nowrap">
          <Ellipsis aria-hidden="true" className={GLYPH} strokeWidth={ICON_STROKE} /> Más.
        </span>
      </p>
    </>
  );
}
