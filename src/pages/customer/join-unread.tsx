import { ErrorState } from '@/components/common/state-views';

type InviteUnreadProps = {
  isOnline: boolean;
  error: unknown;
  onRetry: () => void;
};

/**
 * The invitation could not be read (PLAN 3.2). It takes the focus from the skeleton it replaces.
 * Without a connection it says so itself and shows nothing saved, so the offline strip steps
 * aside (index.css), as on the "Sin conexión" screen.
 */
export function InviteUnread({ isOnline, error, onRetry }: InviteUnreadProps) {
  return (
    <div data-offline-screen={isOnline ? undefined : ''}>
      <ErrorState
        titleLevel={1}
        takesFocus
        title={isOnline ? 'No pudimos abrir la invitación.' : 'Sin conexión.'}
        description="Para ver la invitación necesitas internet. Vuelve a intentar en un momento."
        onRetry={onRetry}
        error={error}
      />
    </div>
  );
}
