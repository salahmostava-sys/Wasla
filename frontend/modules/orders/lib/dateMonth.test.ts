import { describe, expect, it } from 'vitest';
import {
  dateStr,
  getDaysInMonth,
  isPastMonth,
  monthLabel,
  monthYear,
  shiftYearMonth,
} from './dateMonth';

describe('dateMonth utility', () => {
  it('calculates days in month correctly', () => {
    expect(getDaysInMonth(2026, 2)).toBe(28); // Feb 2026
    expect(getDaysInMonth(2024, 2)).toBe(29); // Feb 2024 (leap year)
    expect(getDaysInMonth(2026, 7)).toBe(31); // July 2026
  });

  it('formats monthLabel in Arabic locale', () => {
    const label = monthLabel(2026, 7);
    expect(label).toBeDefined();
    expect(typeof label).toBe('string');
  });

  it('formats dateStr and monthYear with zero padding', () => {
    expect(dateStr(2026, 7, 5)).toBe('2026-07-05');
    expect(monthYear(2026, 7)).toBe('2026-07');
  });

  it('shifts month forward or backward crossing year boundaries', () => {
    expect(shiftYearMonth(2026, 12, 1)).toEqual({ y: 2027, m: 1 });
    expect(shiftYearMonth(2026, 1, -1)).toEqual({ y: 2025, m: 12 });
    expect(shiftYearMonth(2026, 5, 0)).toEqual({ y: 2026, m: 5 });
    expect(shiftYearMonth(2026, 3, 13)).toEqual({ y: 2027, m: 4 });
  });

  it('checks if month is in the past relative to current date', () => {
    expect(isPastMonth(2020, 1)).toBe(true);
    expect(isPastMonth(2050, 1)).toBe(false);
  });
});
