import type { AppLanguage } from '@app/i18n/language';
import { daysInMonth, shiftMonth } from '@shared/lib/businessMonth';
import { ARABIC_LOCALE } from '@shared/lib/formatters';

export const getDaysInMonth = (y: number, m: number) => daysInMonth(monthYear(y, m));

/**
 * Human-readable "<month> <year>" for the orders month controls.
 *
 * `ar-SA` alone renders the year in Arabic-Indic digits (٢٠٢٦), which reads
 * inconsistently next to the Western digits the rest of the app uses (see
 * `fmtNum`) and against the `tabular-nums` styling of the month controls; the
 * `-u-nu-latn` extension keeps the Arabic month name with Western digits, the
 * same pairing the attendance header already uses.
 *
 * Defaults to Arabic so non-UI callers (export and import-history descriptions)
 * keep their current output.
 */
export const monthLabel = (y: number, m: number, lang: AppLanguage = 'ar') =>
  new Date(y, m - 1, 1).toLocaleDateString(lang === 'ar' ? ARABIC_LOCALE : 'en-US', {
    month: 'long',
    year: 'numeric',
  });

export const dateStr = (y: number, m: number, d: number) =>
  `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

export const monthYear = (y: number, m: number) => `${y}-${String(m).padStart(2, '0')}`;

export const shiftYearMonth = (y: number, m: number, delta: number) => {
  const key = shiftMonth(monthYear(y, m), delta);
  return { y: Number(key.slice(0, 4)), m: Number(key.slice(5, 7)) };
};

export const isPastMonth = (y: number, m: number) => {
  const now = new Date();
  const currentMonthIndex = now.getFullYear() * 12 + (now.getMonth() + 1);
  const selectedMonthIndex = y * 12 + m;
  return selectedMonthIndex < currentMonthIndex;
};
