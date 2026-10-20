// formatters.ts - Utility functions for formatting dates, currency, and numbers

/**
 * Normalize Arabic-Indic digits (٠١٢٣٤٥٦٧٨٩) to ASCII (0123456789).
 * Handles input from date pickers on Arabic-locale devices.
 */
export function normalizeArabicDigits(value: string): string {
  return value.replaceAll(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
}

/**
 * Format a date to YYYY-MM-DD format.
 * @param date - The date object to format.
 * @returns Formatted date string.
 */
export function formatDate(date: Date | null | undefined): string {
    if (!date || !(date instanceof Date) || Number.isNaN(date.getTime())) {
        return '';
    }
    const year = date.getUTCFullYear();
    const month = String(date.getUTCMonth() + 1).padStart(2, '0');
    const day = String(date.getUTCDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

/**
 * Format a number as currency (SAR).
 * @param amount - The amount to format.
 * @param currencySymbol - The symbol of the currency (default is 'ر.س').
 * @returns Formatted currency string.
 */
export function formatCurrency(amount: number | null | undefined, currencySymbol: string = 'ر.س'): string {
    if (amount === null || amount === undefined || Number.isNaN(amount)) {
        return `0.00 ${currencySymbol}`;
    }
    const formattedAmount = new Intl.NumberFormat('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    }).format(amount);
    return `${formattedAmount} ${currencySymbol}`;
}

/**
 * Format a date to the standard DD/MM/YYYY hh:mm A format.
 *
 * Defaults to the current moment when called with no argument. Eleven call
 * sites — print headers, PDF footers, and payslip templates — call it that way
 * meaning "now". Because the parameter used to be required and the body
 * returned '' for a falsy input, every one of those was rendering a BLANK date
 * on printed output. The disabled typecheck gate hid the mismatch.
 *
 * An explicit `null`/`''` still yields '' (a record with no date), so callers
 * that pass a possibly-missing value keep their existing behaviour.
 *
 * @param dateInput ISO date string or Date. Omit for the current date/time.
 * @returns Formatted standard date string, or '' when explicitly given no date.
 */
export function formatStandardDateTime(
    dateInput: string | Date | null | undefined = new Date(),
): string {
    if (!dateInput) return '';
    const d = new Date(dateInput);
    if (Number.isNaN(d.getTime())) return '';

    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const year = d.getFullYear();
    
    let hours = d.getHours();
    const minutes = String(d.getMinutes()).padStart(2, '0');
    const ampm = hours >= 12 ? 'PM' : 'AM';
    
    hours = hours % 12;
    hours = hours || 12; // the hour '0' should be '12'
    const strHours = String(hours).padStart(2, '0');

    return `${day}/${month}/${year} ${strHours}:${minutes} ${ampm}`;
}

/**
 * Arabic locale for every date/number shown in the app: Gregorian calendar and
 * Western digits. Plain ar-SA (and ar-SA-u-nu-latn) defaults to the Hijri
 * Umm al-Qura calendar in browsers, which rendered October 2026 as
 * "جمادى الأولى ١٤٤٨ هـ" on the salary page and printed payslips.
 */
export const ARABIC_LOCALE = 'ar-SA-u-ca-gregory-nu-latn';

/** Locale for Intl/toLocale* calls in the current UI language. */
export function uiLocale(lang: string | null | undefined): string {
    return lang?.startsWith('en') ? 'en-US' : ARABIC_LOCALE;
}

/**
 * Format a Date as YYYY-MM-DD using its LOCAL calendar fields.
 *
 * Never use `date.toISOString().slice(0, 10)` for a calendar date: toISOString
 * is UTC, so in Saudi time (UTC+3) a local midnight becomes the previous day.
 */
export function toLocalISODate(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

/**
 * Get today's date in YYYY-MM-DD format (local timezone).
 * Drop-in replacement for the common `format(new Date(), 'yyyy-MM-dd')` pattern
 * that avoids importing date-fns just for this.
 */
export function todayISO(): string {
    return toLocalISODate(new Date());
}

/** Local calendar date `days` days from today, as YYYY-MM-DD. */
export function daysFromTodayISO(days: number): string {
    const d = new Date();
    d.setDate(d.getDate() + days);
    return toLocalISODate(d);
}

/**
 * Last calendar day of a YYYY-MM month as YYYY-MM-DD — pure arithmetic, no
 * time zone involved (Date.UTC day 0 of the next month).
 */
export function monthEndISO(monthYear: string): string {
    const [year, month] = monthYear.split('-').map(Number);
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
}

/**
 * Format a number with commas as thousands separators.
 * @param num - The number to format.
 * @returns Formatted number string.
 */
export function formatNumber(num: number | null | undefined): string {
    if (num === null || num === undefined || Number.isNaN(num)) {
        return '0';
    }
    return new Intl.NumberFormat('en-US').format(num);
}
