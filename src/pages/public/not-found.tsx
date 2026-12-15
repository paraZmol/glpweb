import { Highlight } from '@/components/brand/highlight';
import { ButtonLink } from '@/components/common/button';
import { ErrorScreen } from '@/components/errors/error-screen';
import { useSession } from '@/features/auth/use-session';
import { usePageTitle } from '@/lib/page-title';
import { ROUTES } from '@/lib/routes';

/**
 * The ways on from an address that does not exist. Whoever is signed in is taken to the area of
 * their role, never asked to sign in again; while the session is still unknown only the way
 * that suits everybody shows, so no button appears to be taken away a moment later.
 */
function WaysOn() {
  const session = useSession();
  if (session.status === 'signedIn') {
    return (
      <>
        <ButtonLink to={ROUTES.appEntry} variant="primary" size="lg">
          Ir a mi inicio
        </ButtonLink>
        <ButtonLink to={ROUTES.home} variant="line" size="lg">
          Ver la portada
        </ButtonLink>
      </>
    );
  }
  return (
    <>
      <ButtonLink to={ROUTES.home} variant="primary" size="lg">
        Ir al inicio
      </ButtonLink>
      {session.status === 'signedOut' && (
        <ButtonLink to={ROUTES.signIn} variant="line" size="lg">
          Ingresar
        </ButtonLink>
      )}
    </>
  );
}

/** Any address the app does not know. Says so and offers the usual ways on. */
export function NotFoundPage() {
  usePageTitle('Página no encontrada');
  return (
    <ErrorScreen
      code="Error 404"
      title={
        <>
          Esta página <Highlight>no existe.</Highlight>
        </>
      }
      description="Puede que el enlace esté mal escrito o que la página haya cambiado de lugar. Tu gas sigue donde siempre."
      actions={<WaysOn />}
    />
  );
}
