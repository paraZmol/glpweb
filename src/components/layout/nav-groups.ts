import {
  BadgePercent,
  ChartColumn,
  ClipboardCheck,
  ClipboardList,
  type LucideIcon,
  Map as MapIcon,
  Tags,
  Truck,
  Warehouse,
} from 'lucide-react';
import type { AppArea } from '@/domain/auth/access';
import { AREA_HOME, ROUTES } from '@/lib/routes';
import type { NavItem } from './nav-items';

export type WorkArea = Exclude<AppArea, 'customer'>;

/**
 * Destinations of a work area after its home (PLAN 3.1, 3.3–3.5). Each inner list is one
 * destination on a phone (the first screen, covering the others) and one each on a desktop:
 * the catalogue with its promotions, and the plant (stock and vehicles). The driver reads the
 * vehicles and never sees the plant stock (PLAN §11, 2026-10-16), and has its shift (PLAN 5.1).
 */
const navItem = (to: string, label: string, icon: LucideIcon, detail?: string): NavItem => ({
  to,
  label,
  icon,
  detail,
});
const PROMOTIONS = (to: string) =>
  navItem(to, 'Promociones', BadgePercent, 'Rebajas con fecha de cierre');
const VEHICLES = (to: string) => navItem(to, 'Vehículos', Truck, 'Cuántos balones lleva cada uno');

export const MORE: Record<WorkArea, { label: string; icon: LucideIcon; items: NavItem[] }[]> = {
  office: [
    // The monitor, the orders and the shifts of the day: one destination on a phone, three tabs.
    {
      label: 'Monitor',
      icon: MapIcon,
      items: [
        navItem(AREA_HOME.office, 'Monitor', MapIcon),
        navItem(ROUTES.officeOrders, 'Pedidos', ClipboardList),
        navItem(ROUTES.officeShifts, 'Jornadas', ClipboardCheck),
      ],
    },
    {
      label: 'Catálogo',
      icon: Tags,
      items: [
        navItem(ROUTES.officeCatalog, 'Catálogo', Tags, 'Productos y precios'),
        PROMOTIONS(ROUTES.officePromotions),
      ],
    },
    {
      label: 'Planta',
      icon: Warehouse,
      items: [
        navItem(ROUTES.officeStock, 'Stock', Warehouse, 'Balones en planta'),
        VEHICLES(ROUTES.officeVehicles),
      ],
    },
    // PLAN 8.1–8.2: the figures of a day or a range (the money only for the owner, inside).
    {
      label: 'Reportes',
      icon: ChartColumn,
      items: [
        navItem(ROUTES.officeReports, 'Reportes', ChartColumn, 'Cifras del día y por fechas'),
      ],
    },
  ],
  // The driver's catalogue is read for its prices and promotions; it is called the same everywhere.
  driver: [
    {
      label: 'Jornada',
      icon: ClipboardCheck,
      items: [navItem(ROUTES.driverShift, 'Jornada', ClipboardCheck)],
    },
    {
      label: 'Catálogo',
      icon: Tags,
      items: [navItem(ROUTES.driverCatalog, 'Catálogo', Tags), PROMOTIONS(ROUTES.driverPromotions)],
    },
    { label: 'Vehículos', icon: Truck, items: [VEHICLES(ROUTES.driverVehicles)] },
  ],
  platform: [],
};
