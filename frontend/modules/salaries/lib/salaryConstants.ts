import type { SalaryRow } from '@modules/salaries/types/salary.types';
import { tl } from '@app/i18n/literals';

export const statusLabels: Record<string, string> = { get pending() { return tl('معلّق'); }, get approved() { return tl('معتمد'); }, get paid() { return tl('مصروف'); } };
export const statusStyles: Record<string, string> = { pending: 'badge-warning', approved: 'badge-info', paid: 'badge-success' };

export const SALARY_CARD_SKELETON_KEYS = [
  'salary-card-skeleton-1',
  'salary-card-skeleton-2',
  'salary-card-skeleton-3',
  'salary-card-skeleton-4',
  'salary-card-skeleton-5',
  'salary-card-skeleton-6',
  'salary-card-skeleton-7',
  'salary-card-skeleton-8',
] as const;

export const getStatusStyleForPrint = (status: SalaryRow['status']) => {
  // Print runs in an iframe without the app stylesheet, so these are the literal
  // DESIGN.md §2 role shades: success / primary / warning text on their own tints.
  if (status === 'paid') return 'background:#e4f4ec;color:#0c6b3c';
  if (status === 'approved') return 'background:#e6edf8;color:#1e40af';
  return 'background:#fef3dc;color:#8a4b00';
};

export const getOrdersCellBackground = (
  orders: number,
  hitTarget: boolean,
  defaultBackground: string | undefined
) => {
  if (orders === 0) return undefined;
  if (hitTarget) return 'rgba(34,197,94,0.08)';
  return defaultBackground;
};

export const toComparableSortValue = (value: unknown): string | number => {
  if (typeof value === 'number' || typeof value === 'string') return value;
  return Number(value) || 0;
};

export const shortEmployeeName = (name: string) => {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return parts.slice(0, 3).join(' ');
};

const DELIVERY_RIDER_TITLES = new Set([
  'مندوب التوصيل',
  'مندوب توصيل',
  'delivery rider',
  'rider',
]);

const FIELD_SUPERVISOR_TITLES = new Set([
  'مشرف ميدان',
  'مشرف ميداني',
  'field supervisor',
]);

export const getSalaryJobTitleDisplay = (jobTitle: string, isRTL: boolean): string => {
  const normalizedTitle = jobTitle.trim().toLocaleLowerCase();
  if (DELIVERY_RIDER_TITLES.has(normalizedTitle)) return isRTL ? 'مندوب' : 'Rider';
  if (FIELD_SUPERVISOR_TITLES.has(normalizedTitle)) return isRTL ? 'مشرف' : 'Supervisor';
  return jobTitle;
};
