import { ChevronRight, ClipboardCheck, ClipboardList, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router';
import { Panel } from '@/components/layout/page-header';
import { ICON_STROKE } from '@/lib/icons';
import { ROUTES } from '@/lib/routes';

type Task = { to: string; label: string; detail: string; icon: LucideIcon };

const TASKS: Task[] = [
  {
    to: ROUTES.officeOrders,
    label: 'Pedidos',
    detail: 'Los que están en curso, asignar y tomar uno por teléfono',
    icon: ClipboardList,
  },
  {
    to: ROUTES.officeShifts,
    label: 'Jornadas',
    detail: 'Aprobar o rechazar quién sale a repartir',
    icon: ClipboardCheck,
  },
];

/** What the central does all day, one tap from the monitor (PLAN 4.4, 4.5, 5.2). */
export function OfficeToday() {
  return (
    <Panel dense>
      <h2 className="text-lg font-bold">Para atender hoy</h2>
      <ul className="mt-3 flex flex-col gap-2">
        {TASKS.map(({ to, label, detail, icon: Icon }) => (
          <li key={to}>
            <Link
              to={to}
              className="press flex min-h-16 items-center gap-3 rounded-lg bg-muted px-3.5 py-3 motion-instant"
            >
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary-soft text-primary-text">
                <Icon aria-hidden="true" className="size-5" strokeWidth={ICON_STROKE} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-heading font-bold">{label}</span>
                <span className="block text-sm text-muted-foreground">{detail}</span>
              </span>
              <ChevronRight
                aria-hidden="true"
                className="size-5 shrink-0 text-muted-foreground"
                strokeWidth={ICON_STROKE}
              />
            </Link>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
