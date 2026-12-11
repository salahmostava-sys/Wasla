import { parseCellToAttendance, type ShiftGrid } from './shiftsGrid';

/** Fewer remaining hours than this marks an employee «قريب» from the monthly target. */
export const HOURS_NEAR_THRESHOLD = 30;

const MIN_DAY_HOURS = 0.5;
const MAX_DAY_HOURS = 24;

const round2 = (value: number): number => Math.round(value * 100) / 100;

/** Arabic-Indic (٠-٩) and extended Persian (۰-۹) digits to ASCII. */
function toAsciiDigits(raw: string): string {
  return raw.replace(/[٠-٩۰-۹]/g, (digit) => {
    const code = digit.charCodeAt(0);
    return String(code - (code >= 0x06f0 ? 0x06f0 : 0x0660));
  });
}

/**
 * Hours typed into a shift cell. Accepts Arabic digits and the decimal separators
 * people actually type («٫», «,», «،»). Valid range is half an hour to a full day.
 */
export function parseHoursInput(raw: string): number | null {
  const normalized = toAsciiDigits(raw.trim()).replace(/[٫,،]/g, '.');
  if (!/^\d+(\.\d+)?$/.test(normalized)) return null;
  const hours = round2(Number(normalized));
  if (!Number.isFinite(hours) || hours < MIN_DAY_HOURS || hours > MAX_DAY_HOURS) return null;
  return hours;
}

/** Worked hours of one employee in the month; leave codes (-1, -2) and absence (0) add nothing. */
export function monthHours(grid: ShiftGrid, empId: string, days: number): number {
  let total = 0;
  for (let day = 1; day <= days; day++) {
    const value = grid[`${empId}::${day}`];
    if (value !== undefined && value > 0) total += value;
  }
  return round2(total);
}

export type HoursStatusKind = 'ok' | 'near' | 'far';

export function hoursStatus(hours: number, target: number): { kind: HoursStatusKind; remaining: number } {
  const remaining = round2(Math.max(0, target - hours));
  if (remaining === 0) return { kind: 'ok', remaining };
  return { kind: remaining < HOURS_NEAR_THRESHOLD ? 'near' : 'far', remaining };
}

const PRESENT_WORDS = new Set(['حاضر', 'present']);

/**
 * One imported Excel cell. Attendance mode keeps the old codes. Hours mode reads a
 * number of hours; «حاضر» becomes the app's default day, or 'skip-present' when the
 * app has none (it must never be stored as 1 hour).
 */
export function parseImportCell(
  value: string,
  mode: 'attendance' | 'hours',
  defaultHours: number | null,
): number | null | 'skip-present' {
  if (mode === 'attendance') return parseCellToAttendance(value);
  if (PRESENT_WORDS.has(value)) return defaultHours ?? 'skip-present';
  const code = parseCellToAttendance(value);
  if (code !== null && code <= 0) return code;
  return parseHoursInput(value);
}
