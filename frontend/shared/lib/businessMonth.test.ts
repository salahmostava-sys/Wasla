import { describe, expect, it } from 'vitest';
import {
  daysInMonth,
  elapsedDaysInMonth,
  monthBounds,
  parseMonthKey,
  riyadhToday,
  shiftMonth,
  tryParseMonthKey,
} from './businessMonth';

const NOV_15 = new Date('2026-11-15T10:00:00+03:00');

describe('parseMonthKey', () => {
  it('parses a valid key', () => {
    expect(parseMonthKey('2026-11')).toEqual({ year: 2026, month: 11 });
  });

  it.each(['2026-1', '2026-13', '2026-00', '26-01', '2026-01-01', '', ' 2026-01'])(
    'throws RangeError for %j',
    (key) => {
      expect(() => parseMonthKey(key)).toThrow(RangeError);
    },
  );
});

describe('monthBounds', () => {
  it('handles a leap-year February', () => {
    expect(monthBounds('2028-02')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
  });
  it('handles a non-leap February', () => {
    expect(monthBounds('2026-02').to).toBe('2026-02-28');
  });
  it('handles December', () => {
    expect(monthBounds('2026-12').to).toBe('2026-12-31');
  });
  it('rejects an invalid key', () => {
    expect(() => monthBounds('2026-13')).toThrow(RangeError);
  });
});

describe('daysInMonth', () => {
  it('returns month lengths', () => {
    expect(daysInMonth('2028-02')).toBe(29);
    expect(daysInMonth('2026-04')).toBe(30);
    expect(daysInMonth('2026-12')).toBe(31);
  });
  it('rejects an invalid key', () => {
    expect(() => daysInMonth('bad')).toThrow(RangeError);
  });
});

describe('shiftMonth', () => {
  it('rolls the year forward', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
  });
  it('rolls the year back', () => {
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
  });
  it('returns the same key for 0', () => {
    expect(shiftMonth('2026-05', 0)).toBe('2026-05');
  });
  it('handles large deltas', () => {
    expect(shiftMonth('2026-11', 13)).toBe('2027-12');
    expect(shiftMonth('2026-11', -25)).toBe('2024-10');
  });
  it('rejects an invalid key', () => {
    expect(() => shiftMonth('2026-13', 1)).toThrow(RangeError);
  });
});

describe('elapsedDaysInMonth', () => {
  it('is the full month length for a past month', () => {
    expect(elapsedDaysInMonth('2026-10', NOV_15)).toBe(31);
  });
  it('is the day of month for the current month', () => {
    expect(elapsedDaysInMonth('2026-11', NOV_15)).toBe(15);
  });
  it('is 0 for a future month', () => {
    expect(elapsedDaysInMonth('2026-12', NOV_15)).toBe(0);
  });
  it('uses the Riyadh calendar day, not the machine or UTC day', () => {
    // 2026-11-30T21:30Z is 2026-12-01 00:30 in Riyadh.
    const instant = new Date('2026-11-30T21:30:00Z');
    expect(elapsedDaysInMonth('2026-11', instant)).toBe(30);
    expect(elapsedDaysInMonth('2026-12', instant)).toBe(1);
  });
  it('still counts the previous Riyadh day just before midnight', () => {
    const instant = new Date('2026-11-30T20:59:00Z'); // 23:59 Riyadh on 30 Nov
    expect(elapsedDaysInMonth('2026-11', instant)).toBe(30);
    expect(elapsedDaysInMonth('2026-12', instant)).toBe(0);
  });
  it('rejects an invalid key', () => {
    expect(() => elapsedDaysInMonth('2026-1', NOV_15)).toThrow(RangeError);
  });
});

describe('shiftMonth delta validation', () => {
  it.each([0.5, NaN, Infinity])('rejects non-integer delta %j', (delta) => {
    expect(() => shiftMonth('2026-05', delta)).toThrow(RangeError);
  });
});

describe('tryParseMonthKey', () => {
  it.each([
    ['2026-11', '2026-11'],
    ['2026-1', '2026-01'],
    ['2026-01', '2026-01'],
  ])('normalises %j to %j', (text, key) => {
    expect(tryParseMonthKey(text)).toBe(key);
  });

  it.each(['2026-13', '2026-0', '', 'bad', '2026-01-01', ' 2026-01', null, undefined])(
    'returns null for %j',
    (text) => {
      expect(tryParseMonthKey(text)).toBeNull();
    },
  );
});

describe('riyadhToday', () => {
  it('uses the Riyadh calendar day, not the UTC day', () => {
    // 22:30 UTC on 31 Oct is already 01:30 on 1 Nov in Riyadh (UTC+3).
    expect(riyadhToday(new Date('2026-10-31T22:30:00Z'))).toEqual({ monthKey: '2026-11', day: 1 });
  });
  it('stays on the same day before Riyadh midnight', () => {
    expect(riyadhToday(new Date('2026-10-31T20:59:00Z'))).toEqual({ monthKey: '2026-10', day: 31 });
  });
});
