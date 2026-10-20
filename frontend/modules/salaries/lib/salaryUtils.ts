import type { PlatformSalaryMetric, SalaryRow } from '@modules/salaries/types/salary.types';
import { tl } from '@app/i18n/literals';

export const toCityArabicLabel = (city?: string | null) => {
  if (city === 'makkah') return 'مكة';
  if (city === 'jeddah') return 'جدة';
  return '—';
};

const formatArabicCount = (count: number, noun: string) => `${count.toLocaleString('en-US')} ${noun}`;

export const hasPlatformActivity = (metric?: PlatformSalaryMetric | null) =>
  Boolean(metric && (metric.ordersCount > 0 || metric.shiftDays > 0 || metric.salary > 0));

/**
 * Keywords that identify delivery / field rider roles.
 * Any employee whose job title matches these is treated as a rider.
 *
 * Rule: anyone whose job title does NOT match these keywords is treated as administrative.
 * This means you only need to maintain the RIDER list — all other titles are admin by default.
 *
 * ⚠️ Do NOT add admin titles here. Only delivery / field roles belong in this list.
 */
const RIDER_JOB_TITLE_KEYWORDS = [
  // ── English rider titles ────────────────────────────────────────────────────
  'rider',
  'driver',
  'delivery',
  'courier',
  'dispatch',
  'messenger',
  // ── Arabic rider titles ─────────────────────────────────────────────────────
  'مندوب',
  'سائق',
  'توصيل',
  'موصل',
  'مرسال',
];

const normalizeSalaryJobTitle = (value?: string | null) =>
  String(value ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replaceAll(/[\u064B-\u065F\u0670]/g, '')
    .replaceAll(/[إأآٱ]/g, 'ا')
    .replaceAll('ى', 'ي')
    .replaceAll('ة', 'ه')
    .replaceAll(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replaceAll(/\s+/g, ' ')
    .trim();

/** Returns true when the job title belongs to a delivery / field rider. */
export const isRiderJobTitle = (jobTitle?: string | null): boolean => {
  const normalized = normalizeSalaryJobTitle(jobTitle);
  if (!normalized) return false;
  return RIDER_JOB_TITLE_KEYWORDS.some((keyword) => normalized.includes(keyword));
};

/**
 * Returns true when the employee should be treated as administrative (non-rider).
 *
 * Rule: anyone whose job title is set AND does NOT match rider keywords is administrative.
 * Empty / null job title returns false (unknown role — won't auto-include in salary months).
 */
export const isAdministrativeJobTitle = (jobTitle?: string | null): boolean => {
  const normalized = normalizeSalaryJobTitle(jobTitle);
  if (!normalized) return false;
  return !isRiderJobTitle(jobTitle);
};

/**
 * The single source of truth for the base salary anywhere on the salaries page.
 *
 * One method only: the salary engine's per-platform result — which is the
 * schemes registered in the system applied to the month's activity. Everything
 * that shows a base salary (table column, activity card, payslip, PDF/print,
 * WPS export, persistence) goes through here so they can never disagree.
 *
 * The saved `base_salary` of a previous engine run is deliberately NOT consulted:
 * preferring it made an already-saved row keep a stale number while the platform
 * breakdown next to it showed the freshly computed one.
 *
 * Two deliberate leaf cases, neither of which is a competing method:
 *  - Platform activity exists but the schemes produce nothing → return 0 rather
 *    than masking an unconfigured scheme behind an old number. Approval is
 *    already blocked in that state by getSalaryApprovalBlockReason().
 *  - No platform activity at all (administrative staff) → no scheme applies, so
 *    the manually entered base salary is the only input there is.
 */
export const getDisplayedBaseSalary = (
  row: Pick<SalaryRow, 'platformSalaries' | 'engineBaseSalary'> &
    Partial<Pick<SalaryRow, 'platformMetrics'>>,
) => {
  const platformSalaryTotal = Object.values(row.platformSalaries || {}).reduce(
    (sum, value) => sum + Number(value || 0),
    0,
  );
  if (platformSalaryTotal > 0) return platformSalaryTotal;
  const hasAnyActivity = Object.values(row.platformMetrics || {}).some(hasPlatformActivity);
  if (hasAnyActivity) return 0;
  return Number(row.engineBaseSalary || 0);
};

export const getPrimaryPlatformActivityCount = (metric?: PlatformSalaryMetric | null) => {
  if (!metric) return 0;
  if (metric.workType === 'shift') return metric.shiftDays;
  if (metric.workType === 'hybrid' && metric.ordersCount === 0) return metric.shiftDays;
  return metric.ordersCount;
};

export const getPlatformActivitySummary = (metric?: PlatformSalaryMetric | null) => {
  if (!metric) return '—';
  const orders = metric.ordersCount || 0;
  const shiftDays = metric.shiftDays || 0;

  if (metric.workType === 'shift') {
    return shiftDays > 0 ? formatArabicCount(shiftDays, 'دوام') : '—';
  }

  if (metric.workType === 'hybrid') {
    if (shiftDays > 0 && orders > 0) {
      return `${formatArabicCount(shiftDays, 'دوام')} + ${formatArabicCount(orders, 'طلب')}`;
    }
    if (shiftDays > 0) return formatArabicCount(shiftDays, 'دوام');
    if (orders > 0) return formatArabicCount(orders, 'طلب');
    return metric.salary > 0 ? tl('احتساب مختلط') : '—';
  }

  return orders > 0 ? formatArabicCount(orders, 'طلب') : '—';
};

export const getPlatformActivityCompactSummary = (metric?: PlatformSalaryMetric | null) => {
  if (!metric) return '—';
  const orders = metric.ordersCount || 0;
  const shiftDays = metric.shiftDays || 0;

  if (metric.workType === 'shift') {
    return shiftDays > 0 ? tl('{{value}} د', { value: shiftDays.toLocaleString('en-US') }) : '—';
  }

  if (metric.workType === 'hybrid') {
    if (shiftDays > 0 && orders > 0) {
      return tl('{{value}} د + {{value2}} ط', { value: shiftDays.toLocaleString('en-US'), value2: orders.toLocaleString('en-US') });
    }
    if (shiftDays > 0) return tl('{{value}} د', { value: shiftDays.toLocaleString('en-US') });
    if (orders > 0) return tl('{{value}} ط', { value: orders.toLocaleString('en-US') });
    return metric.salary > 0 ? tl('مختلط') : '—';
  }

  return orders > 0 ? tl('{{value}} ط', { value: orders.toLocaleString('en-US') }) : '—';
};

export const getSalaryRowActivityTotals = (row: Pick<SalaryRow, 'platformMetrics'>) => {
  return Object.values(row.platformMetrics || {}).reduce(
    (acc, metric) => {
      acc.orders += metric.ordersCount || 0;
      acc.shiftDays += metric.shiftDays || 0;
      return acc;
    },
    { orders: 0, shiftDays: 0 }
  );
};

export const getSalaryRowActivitySummary = (row: Pick<SalaryRow, 'platformMetrics'>) => {
  const totals = getSalaryRowActivityTotals(row);
  if (totals.orders > 0 && totals.shiftDays > 0) {
    return tl('{{value}} طلب + {{value2}} دوام', { value: totals.orders.toLocaleString('en-US'), value2: totals.shiftDays.toLocaleString('en-US') });
  }
  if (totals.shiftDays > 0) return tl('{{value}} دوام', { value: totals.shiftDays.toLocaleString('en-US') });
  if (totals.orders > 0) return tl('{{value}} طلب', { value: totals.orders.toLocaleString('en-US') });
  return '—';
};
