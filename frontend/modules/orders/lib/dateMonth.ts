import type { AppLanguage } from '@app/i18n/language';
import { daysInMonth, riyadhToday, shiftMonth } from '@shared/lib/businessMonth';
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

/** True when `y`-`m` is before the current Riyadh business month. */
export const isPastMonth = (y: number, m: number, now: Date = new Date()) =>
  monthYear(y, m) < riyadhToday(now).monthKey;

/** Riyadh day-of-month of `now` when `y`-`m` is the current Riyadh month, otherwise -1. */
export const todayDayInMonth = (y: number, m: number, now: Date = new Date()) => {
  const today = riyadhToday(now);
  return today.monthKey === monthYear(y, m) ? today.day : -1;
};
