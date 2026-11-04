import { monthEndISO } from './formatters';

/** A business month, written 'YYYY-MM'. */
export type MonthKey = string;

const MONTH_KEY_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;
const BUSINESS_TIME_ZONE = 'Asia/Riyadh';

const riyadhDateParts = new Intl.DateTimeFormat('en-CA', {
  timeZone: BUSINESS_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function parseMonthKey(key: string): { year: number; month: number } {
  if (!MONTH_KEY_PATTERN.test(key)) {
    throw new RangeError(`Invalid month key "${key}", expected YYYY-MM`);
  }
  return { year: Number(key.slice(0, 4)), month: Number(key.slice(5, 7)) };
}

/**
 * Tolerant counterpart of `parseMonthKey`: accepts 'YYYY-M' as well as 'YYYY-MM' and returns the
 * canonical key, or null when the text is not a real month.
 */
export function tryParseMonthKey(text: string | null | undefined): MonthKey | null {
  const match = /^(\d{4})-(\d{1,2})$/.exec(text ?? '');
  if (!match) return null;
  const month = Number(match[2]);
  return month >= 1 && month <= 12 ? formatMonthKey(Number(match[1]), month) : null;
}

function formatMonthKey(year: number, month: number): MonthKey {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`;
}

export function monthBounds(key: MonthKey): { from: string; to: string } {
  parseMonthKey(key);
  return { from: `${key}-01`, to: monthEndISO(key) };
}

export function daysInMonth(key: MonthKey): number {
  return Number(monthBounds(key).to.slice(8, 10));
}

export function shiftMonth(key: MonthKey, delta: number): MonthKey {
  if (!Number.isInteger(delta)) {
    throw new RangeError(`Invalid month delta "${delta}", expected an integer`);
  }
  const { year, month } = parseMonthKey(key);
  const index = year * 12 + (month - 1) + delta;
  return formatMonthKey(Math.floor(index / 12), (((index % 12) + 12) % 12) + 1);
}

/** Calendar day (year, month, day) of an instant in Riyadh, independent of the machine time zone. */
function riyadhCalendarDay(instant: Date): { monthKey: MonthKey; day: number } {
  const parts = riyadhDateParts.formatToParts(instant);
  const pick = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return { monthKey: `${pick('year')}-${pick('month')}`, day: Number(pick('day')) };
}

/** The Riyadh business month and day-of-month of `instant` (default: now), independent of the machine time zone. */
export function riyadhToday(instant: Date = new Date()): { monthKey: MonthKey; day: number } {
  return riyadhCalendarDay(instant);
}

/** Days of `key` already elapsed as of `today` (Riyadh day): 0 before the month, its full length after it. */
export function elapsedDaysInMonth(key: MonthKey, today: Date): number {
  parseMonthKey(key);
  const { monthKey, day } = riyadhCalendarDay(today);
  if (key > monthKey) return 0;
  if (key < monthKey) return daysInMonth(key);
  return Math.min(day, daysInMonth(key));
}
