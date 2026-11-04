import { describe, expect, it } from 'vitest';
import { withDeviceTimeZone } from '@shared/test/withDeviceTimeZone';
import {
  dateStr,
  getDaysInMonth,
  isPastMonth,
  monthLabel,
  monthYear,
  shiftYearMonth,
  todayDayInMonth,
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

describe('dateMonth on Riyadh time', () => {
  // 22:30 UTC on 31 Oct is 01:30 on 1 Nov in Riyadh, but still 31 Oct on a US device.
  const riyadhNov1 = new Date('2030-10-31T22:30:00Z');

  it('isPastMonth follows the Riyadh month, not the device month', () => {
    withDeviceTimeZone('America/Los_Angeles', () => {
      expect(isPastMonth(2030, 10, riyadhNov1)).toBe(true);
      expect(isPastMonth(2030, 11, riyadhNov1)).toBe(false);
    });
  });

  it('todayDayInMonth returns the Riyadh day in the current month and -1 elsewhere', () => {
    withDeviceTimeZone('America/Los_Angeles', () => {
      expect(todayDayInMonth(2030, 11, riyadhNov1)).toBe(1);
      expect(todayDayInMonth(2030, 10, riyadhNov1)).toBe(-1);
    });
  });
});
