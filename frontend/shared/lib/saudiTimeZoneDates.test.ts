/**
 * Calendar-date regressions that only show up OUTSIDE UTC.
 *
 * CI runs in UTC, where `toISOString().slice(0, 10)` happens to give the right
 * day. The business runs in Saudi time (UTC+3), where it gives the previous day
 * for every local midnight — which dropped the last day of each month from
 * payroll work days and shifted imported Excel dates back one day. These tests
 * pin the process to Asia/Riyadh so that class of bug fails here first.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { daysFromTodayISO, monthEndISO, todayISO, toLocalISODate } from './formatters';
import { parseExcelDate } from './excelDateParse';
import { parseTierRenewalDate } from './employeeTierExcel';

const originalTz = process.env.TZ;

describe('calendar dates in Saudi time (UTC+3)', () => {
  beforeAll(() => { process.env.TZ = 'Asia/Riyadh'; });
  afterAll(() => { process.env.TZ = originalTz; });
  afterEach(() => { vi.useRealTimers(); });

  it('is actually running in UTC+3', () => {
    expect(new Date(2026, 9, 31).getTimezoneOffset()).toBe(-180);
  });

  it('monthEndISO returns the real last day of the month', () => {
    expect(monthEndISO('2026-10')).toBe('2026-10-31');
    expect(monthEndISO('2026-02')).toBe('2026-02-28');
    expect(monthEndISO('2028-02')).toBe('2028-02-29');
    expect(monthEndISO('2026-12')).toBe('2026-12-31');
    expect(monthEndISO('2026-04')).toBe('2026-04-30');
  });

  it('toLocalISODate keeps local midnight on its own day', () => {
    expect(toLocalISODate(new Date(2026, 9, 31, 0, 0))).toBe('2026-10-31');
  });

  it('todayISO is the Saudi date between midnight and 3 AM', () => {
    vi.useFakeTimers();
    // 01:30 on 20 Oct in Riyadh is still 19 Oct in UTC.
    vi.setSystemTime(new Date('2026-10-19T22:30:00Z'));
    expect(todayISO()).toBe('2026-10-20');
    expect(daysFromTodayISO(30)).toBe('2026-11-19');
  });

  it('parseExcelDate keeps serial-number dates on the right day', () => {
    expect(parseExcelDate(46310)).toBe('2026-10-15');
    expect(parseExcelDate(46326)).toBe('2026-10-31');
    expect(parseExcelDate('15/10/2026')).toBe('2026-10-15');
  });

  it('parseTierRenewalDate keeps non-ISO text dates on the right day', () => {
    expect(parseTierRenewalDate('10/15/2026')).toBe('2026-10-15');
    expect(parseTierRenewalDate(46310)).toBe('2026-10-15');
  });
});
