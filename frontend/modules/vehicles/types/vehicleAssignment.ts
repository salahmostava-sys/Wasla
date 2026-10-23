import { tl } from '@app/i18n/literals';

export type Vehicle = {
  id: string;
  plate_number: string;
  type: 'motorcycle' | 'car';
  brand: string | null;
  model: string | null;
  status: string;
};

export type Employee = { id: string; name: string };

export type RentalAssignment = {
  id: string;
  vehicle_id: string;
  lessor_name: string;
  start_date: string;
  end_date: string | null;
  returned_at?: string | null;
  notes: string | null;
  vehicles?: { plate_number?: string; type?: string } | null;
};

export type Assignment = {
  id: string;
  vehicle_id: string;
  employee_id: string;
  start_date: string;
  start_at: string | null;
  end_date: string | null;
  returned_at: string | null;
  notes: string | null;
  reason: string | null;
  vehicles?: { plate_number: string; type: string } | null;
  employees?: { name: string } | null;
};

export type AssignmentStatusFilter = 'all' | 'active' | 'returned';

export const isAssignmentStatusFilter = (value: string): value is AssignmentStatusFilter =>
  value === 'all' || value === 'active' || value === 'returned';

export const calcDuration = (
  start: string | null,
  end: string | null,
  formatUnit = (count: number, unit: 'day' | 'hour') => unit === 'day' ? tl('{{count}} يوم', { count }) : tl('{{count}} ساعة', { count }),
) => {
  if (!start) return '—';
  const startDate = new Date(start);
  const endDate = end ? new Date(end) : new Date();
  const durationMs = endDate.getTime() - startDate.getTime();
  const days = Math.floor(durationMs / (1000 * 60 * 60 * 24));
  const hours = Math.floor((durationMs % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
  // Hours only matter for short hand-overs; «294 يوم 15 ساعة» was noise, since most
  // hand-overs are recorded at midnight anyway.
  if (days >= 3) return formatUnit(days, 'day');
  if (days > 0) return `${formatUnit(days, 'day')} ${formatUnit(hours, 'hour')}`;
  return formatUnit(hours, 'hour');
};
