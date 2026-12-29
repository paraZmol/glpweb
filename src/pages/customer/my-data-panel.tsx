import { Download, RotateCcw } from 'lucide-react';
import { Button } from '@/components/common/button';
import { InlineAlert } from '@/components/common/inline-alert';
import { TextLink } from '@/components/common/text-link';
import { Panel } from '@/components/layout/page-header';
import { type MyDataOutcome, useDownloadMyData } from '@/features/account/use-download-my-data';
import { ICON_STROKE } from '@/lib/icons';
import { ROUTES } from '@/lib/routes';
import { useOnlineStatus } from '@/lib/use-online-status';

export const MY_DATA_LABEL = 'Descargar mis datos';
const BUSY_TEXT = 'Preparando tu archivo. Puede tardar unos segundos.';
const OFFLINE_TEXT = 'Sin conexión: la descarga necesita internet. Vuelve a intentar con señal.';

function Outcome({ outcome }: { outcome: MyDataOutcome }) {
  if (outcome.status === 'failed') {
    return <InlineAlert tone="error">{outcome.message}</InlineAlert>;
  }
  if (outcome.status === 'alreadyToday') {
    return <InlineAlert tone="info">{outcome.message}</InlineAlert>;
  }
  // A list cut at its cap is not part of the good news: it goes apart, as a warning.
  return (
    <div className="flex flex-col gap-2">
      <InlineAlert tone="success">
        Se guardó <span className="wrap-anywhere">{outcome.fileName}</span>. Búscalo en Descargas.
        Si no aparece, toca otra vez el botón antes de cerrar o recargar esta página. Trae tus datos
        personales: guárdalo en un lugar seguro.
      </InlineAlert>
      {outcome.notices.length > 0 && (
        <InlineAlert tone="warning">
          <ul className="flex flex-col gap-1">
            {outcome.notices.map((notice) => (
              <li key={notice}>{notice}</li>
            ))}
          </ul>
        </InlineAlert>
      )}
    </div>
  );
}

/**
 * "Copia de tus datos" in «Tu cuenta» (PLAN 10.2b-a): a copy of what the account may read about itself,
 * prepared on the tap and saved on this device. What it leaves out is asked as the privacy
 * policy says.
 */
export function MyDataPanel({ uid }: { uid: string }) {
  const { download, isDownloading, outcome: lastOutcome } = useDownloadMyData(uid);
  const isOnline = useOnlineStatus();
  // A failure for lack of connection is told once, by the offline hint, and is gone with it
  // when the signal comes back.
  const outcome = lastOutcome?.status === 'failed' && lastOutcome.offline ? null : lastOutcome;
  const failed = outcome?.status === 'failed';
  const hint = isDownloading ? BUSY_TEXT : isOnline ? null : OFFLINE_TEXT;

  return (
    <Panel>
      <section aria-labelledby="copia-de-tus-datos">
        <h2 id="copia-de-tus-datos" className="text-xl font-bold">
          Copia de tus datos
        </h2>
        <p className="mt-1.5 text-muted-foreground">
          Un archivo con tu perfil, tus direcciones, los pedidos que hiciste como cliente y, si
          trabajas en una distribuidora, parte de tu registro de trabajo.
        </p>
        <p className="mt-2 text-muted-foreground">
          Está en un formato técnico (JSON): es para guardarlo o entregarlo, no para leerlo como un
          documento. Se arma en este dispositivo, no se envía a nadie y puedes descargarlo una vez
          al día. Lo que no trae lo pides como indica la{' '}
          <TextLink to={ROUTES.privacy}>Política de privacidad</TextLink>.
        </p>
        <Button
          variant="line"
          className="mt-5"
          wraps
          loading={isDownloading}
          loadingLabel="Preparando…"
          disabled={!isOnline}
          onClick={() => void download()}
        >
          {failed ? (
            <RotateCcw aria-hidden="true" strokeWidth={ICON_STROKE} />
          ) : (
            <Download aria-hidden="true" strokeWidth={ICON_STROKE} />
          )}
          {failed ? 'Reintentar' : MY_DATA_LABEL}
        </Button>
        <div aria-live="polite">
          {hint && <p className="mt-3 text-sm text-muted-foreground">{hint}</p>}
        </div>
        {outcome && (
          <div className="mt-4">
            <Outcome outcome={outcome} />
          </div>
        )}
      </section>
    </Panel>
  );
}
