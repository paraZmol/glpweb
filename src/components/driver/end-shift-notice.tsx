import { ChevronDown } from 'lucide-react';
import { ICON_STROKE } from '@/lib/icons';

type EndShiftNoticeProps = { notice: { first: string; more: string } };

/**
 * The notice above "Terminar jornada" (avisos-pedidos §9.6): its words never change, only how
 * much shows at once. The first sentence is read; the rest opens with "Ver más" (56 px target).
 */
export function EndShiftNotice({ notice }: EndShiftNoticeProps) {
  return (
    <div className="mb-6 text-lg">
      <p>{notice.first}</p>
      <details className="group">
        <summary className="flex min-h-14 w-fit cursor-pointer list-none items-center gap-2 font-semibold underline underline-offset-4 [&::-webkit-details-marker]:hidden">
          Ver más
          <ChevronDown
            aria-hidden="true"
            className="size-5 group-open:rotate-180"
            strokeWidth={ICON_STROKE}
          />
        </summary>
        <p>{notice.more}</p>
      </details>
    </div>
  );
}
