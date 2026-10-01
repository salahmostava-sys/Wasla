import { differenceInDays, parseISO } from 'date-fns';

/**
 * Date-derived residency/probation helpers for the Employees module.
 * Single source of truth — previously duplicated in the types module and
 * `employeeUtils.ts` (review findings 3.2/3.3).
 */

export const calcResidency = (expiry?: string | null) => {
  if (!expiry) return { days: null as number | null, status: 'unknown' as const };
  const days = differenceInDays(parseISO(expiry), new Date());
  const status = days >= 0 ? 'valid' : 'expired';
  return { days, status };
};

export const dayColorByThreshold = (days: number | null): string => {
  if (days === null) return '';
  if (days < 0) return 'text-destructive font-bold';
  if (days <= 30) return 'text-warning font-medium';
  if (days <= 60) return 'text-amber-500';
  return 'text-success';
};

export const residencyStatusLabel = (status: 'valid' | 'expired' | 'unknown'): string => {
  if (status === 'valid') return 'صالحة';
  if (status === 'expired') return 'منتهية';
  return '';
};

export const probationColor = (days: number): string => {
  if (days < 0) return 'text-muted-foreground';
  if (days <= 7) return 'text-destructive';
  if (days <= 30) return 'text-warning';
  return 'text-success';
};
