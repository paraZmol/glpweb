import { Highlight } from '@/components/brand/highlight';
import { ButtonLink } from '@/components/common/button';
import type { AppArea } from '@/domain/auth/access';
import { usePageTitle } from '@/lib/page-title';
import { AREA_HOME, ROUTES } from '@/lib/routes';
import { ErrorScreen } from './error-screen';

/** Who a zone is for. Says it in general words: nothing about any distributor leaks here. */
export type Audience = AppArea | 'owners';

const AUDIENCE_COPY: Record<Audience, string> = {
  customer: 'Esta parte es para quienes piden gas.',
  driver: 'Esta parte es para el reparto de la distribuidora.',
  office: 'Esta parte es para la central de la distribuidora.',
  platform: 'Esta parte es para el equipo de Hornilla.',
  owners: 'Esta parte es solo para quien es titular de la distribuidora.',
};

/** The sentence that says for whom a zone is. */
export function audienceCopy(audience: Audience): string {
  return AUDIENCE_COPY[audience];
}

type ForbiddenScreenProps = {
  audience: Audience;
  /** Where "Ir a mi inicio" goes: the home of the area the account does have. */
  homeArea: AppArea;
};

/** An account asked for a zone of another role (PLAN 4.7): it says so, instead of redirecting. */
export function ForbiddenScreen({ audience, homeArea }: ForbiddenScreenProps) {
  usePageTitle('Sin acceso');
  return (
    <ErrorScreen
      code="Error 403"
      title={
        <>
          Esta parte no es <Highlight>para tu cuenta.</Highlight>
        </>
      }
      description={`${AUDIENCE_COPY[audience]} Con tu cuenta puedes seguir desde tu inicio.`}
      actions={
        <>
          <ButtonLink to={AREA_HOME[homeArea]} replace variant="primary" size="lg">
            Ir a mi inicio
          </ButtonLink>
          <ButtonLink to={ROUTES.home} variant="line" size="lg">
            Ver la portada
          </ButtonLink>
        </>
      }
    />
  );
}
