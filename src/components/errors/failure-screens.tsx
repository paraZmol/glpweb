import { RefreshCw } from 'lucide-react';
import { Highlight } from '@/components/brand/highlight';
import { Button, ButtonLink } from '@/components/common/button';
import { ICON_STROKE } from '@/lib/icons';
import { reloadForUpdate, updateAlreadyTried } from '@/lib/error-kind';
import { usePageTitle } from '@/lib/page-title';
import { ROUTES } from '@/lib/routes';
import { ErrorScreen } from './error-screen';

/** Reloads the page: what "Reintentar" does when a whole screen failed. */
const reload = () => window.location.reload();

function RetryButton({
  label = 'Reintentar',
  onClick = reload,
}: {
  label?: string;
  onClick?: () => void;
}) {
  return (
    <Button variant="primary" size="lg" onClick={onClick}>
      <RefreshCw aria-hidden="true" strokeWidth={ICON_STROKE} />
      {label}
    </Button>
  );
}

/** Reloading the address (not a client navigation): it also works when the router is broken. */
function HomeLink({ label }: { label: string }) {
  return (
    <ButtonLink to={ROUTES.home} reloadDocument variant="line" size="lg">
      {label}
    </ButtonLink>
  );
}

/**
 * Something broke in the app. The person never reads what broke: only that it is on our side
 * and what can be done.
 */
export function ServerErrorScreen() {
  usePageTitle('Algo falló');
  return (
    <ErrorScreen
      code="Error 500"
      title={
        <>
          Algo <Highlight>falló.</Highlight>
        </>
      }
      description="Es un problema nuestro, no tuyo. Vuelve a intentar o regresa al inicio: tus datos siguen guardados."
      actions={
        <>
          <RetryButton />
          <HomeLink label="Volver al inicio" />
        </>
      }
    />
  );
}

/** A part of the app could not be downloaded because a newer version replaced it. */
export function NewVersionScreen() {
  usePageTitle('Versión nueva');
  const triedAlready = updateAlreadyTried();
  return (
    <ErrorScreen
      title={
        <>
          Hay una versión nueva de <Highlight>Hornilla.</Highlight>
        </>
      }
      description={
        triedAlready
          ? 'Todavía no llegó a este dispositivo. Cierra Hornilla, ábrela de nuevo y vuelve a actualizar.'
          : 'Actualiza para seguir usándola. Tus datos siguen guardados.'
      }
      actions={
        <>
          <RetryButton label="Actualizar" onClick={() => void reloadForUpdate()} />
          <HomeLink label="Ir al inicio" />
        </>
      }
    />
  );
}

/**
 * A part of the app did not download although the device reports a connection, and nothing shows
 * that a new version replaced it: a weak signal or a new version, so it says both (2026-12-23).
 * Retrying lets a waiting new version take over, if there is one.
 */
export function PartFailedScreen() {
  usePageTitle('No se pudo abrir');
  return (
    <ErrorScreen
      title={
        <>
          No pudimos abrir esta <Highlight>pantalla.</Highlight>
        </>
      }
      description="No terminó de llegar a este dispositivo: puede ser la señal o una versión nueva de Hornilla. Vuelve a intentar; tus datos siguen guardados."
      actions={
        <>
          <RetryButton onClick={() => void reloadForUpdate()} />
          <HomeLink label="Ir al inicio" />
        </>
      }
    />
  );
}

/** The app opened without a connection and what this screen needs is not on the device. */
export function OfflineScreen() {
  usePageTitle('Sin conexión');
  return (
    <ErrorScreen
      title={
        <>
          Sin <Highlight>conexión.</Highlight>
        </>
      }
      description="Para abrir esta pantalla Hornilla necesita internet. Revisa tu señal o tu wifi y vuelve a intentar."
      actions={<RetryButton />}
    />
  );
}

/** The service answered that it has no room left (free quota spent) or is down for a while. */
export function BusyScreen() {
  usePageTitle('Hornilla está ocupado');
  return (
    <ErrorScreen
      code="Error 503"
      title={
        <>
          Hornilla está muy <Highlight>ocupado ahora.</Highlight>
        </>
      }
      description="Vuelve a intentar en unos minutos. Tus datos siguen guardados."
      actions={
        <>
          <RetryButton />
          <HomeLink label="Volver al inicio" />
        </>
      }
    />
  );
}
