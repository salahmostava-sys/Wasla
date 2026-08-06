import { format } from 'date-fns';

/**
 * `vehicle_assignments` carries the handover moment twice: `start_at` (a timestamp, what the
 * assignment screens display) and `start_date` (a plain date, what fuel/km import uses to
 * decide which rider a given day belongs to). Both must always be written together — writing
 * only `start_at` leaves `start_date` stale, and the import silently attributes days to the
 * wrong rider or to nobody at all.
 */
export const startDatePayload = (localDateTime: string): { start_at: string; start_date: string } => {
  const at = new Date(localDateTime);
  return { start_at: at.toISOString(), start_date: format(at, 'yyyy-MM-dd') };
};

/** Formats a stored timestamp for an `<input type="datetime-local">`; empty string when absent/invalid. */
export const toLocalInput = (value: string | null): string => {
  if (!value) return '';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '';
  return `${format(parsed, 'yyyy-MM-dd')}T${format(parsed, 'HH:mm')}`;
};
