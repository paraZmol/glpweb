const MS_PER_MINUTE = 60_000;
const MINUTES_PER_HOUR = 60;
const MINUTES_PER_DAY = 1440;

/** How long an order has waited, to say it plainly: "hace 4 min", "hace 1 h 20 min". */
export function ageLabel(createdAt: Date, now: Date): string {
  const minutes = Math.max(0, Math.floor((now.getTime() - createdAt.getTime()) / MS_PER_MINUTE));
  if (minutes < 1) return 'hace menos de 1 min';
  if (minutes < MINUTES_PER_HOUR) return `hace ${minutes} min`;
  if (minutes >= MINUTES_PER_DAY) return 'hace más de un día';
  const rest = minutes % MINUTES_PER_HOUR;
  const hours = Math.floor(minutes / MINUTES_PER_HOUR);
  return rest === 0 ? `hace ${hours} h` : `hace ${hours} h ${rest} min`;
}
