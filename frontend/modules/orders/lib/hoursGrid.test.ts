import { describe, expect, it } from 'vitest';
import {
  HOURS_NEAR_THRESHOLD,
  hoursStatus,
  monthHours,
  parseHoursInput,
  parseImportCell,
} from './hoursGrid';
import { processImportRows, type ShiftGrid } from './shiftsGrid';

function runImport(matrix: unknown[][], mode: 'attendance' | 'hours', defaultHours: number | null = null) {
  let grid: ShiftGrid = {};
  const setGrid = (update: ShiftGrid | ((prev: ShiftGrid) => ShiftGrid)) => {
    grid = typeof update === 'function' ? update(grid) : update;
  };
  const nameMap = new Map([['أحمد علي', 'emp-1']]);
  const result = processImportRows(matrix, [1, 2, 3], nameMap, setGrid, mode, defaultHours);
  return { grid, result };
}

describe('parseHoursInput', () => {
  it('reads plain, Arabic-Indic and comma decimals', () => {
    expect(parseHoursInput('9.5')).toBe(9.5);
    expect(parseHoursInput('٩٫٥')).toBe(9.5);
    expect(parseHoursInput('9,5')).toBe(9.5);
    expect(parseHoursInput('9،5')).toBe(9.5);
    expect(parseHoursInput(' 12 ')).toBe(12);
    expect(parseHoursInput('۱۰')).toBe(10);
  });

  it('keeps hours within half an hour and a full day', () => {
    expect(parseHoursInput('0.5')).toBe(0.5);
    expect(parseHoursInput('24')).toBe(24);
    expect(parseHoursInput('0')).toBeNull();
    expect(parseHoursInput('0.25')).toBeNull();
    expect(parseHoursInput('25')).toBeNull();
    expect(parseHoursInput('-3')).toBeNull();
  });

  it('rejects text and rounds to two decimals', () => {
    expect(parseHoursInput('abc')).toBeNull();
    expect(parseHoursInput('')).toBeNull();
    expect(parseHoursInput('9.5.1')).toBeNull();
    expect(parseHoursInput('7.333')).toBe(7.33);
  });
});

describe('monthHours', () => {
  it('sums worked hours only, ignoring leave codes', () => {
    const grid: ShiftGrid = { 'e1::1': 12, 'e1::2': 9.5, 'e1::3': -1, 'e1::4': -2, 'e1::5': 0, 'e2::1': 10 };
    expect(monthHours(grid, 'e1', 30)).toBe(21.5);
  });

  it('avoids floating point drift', () => {
    expect(monthHours({ 'e1::1': 0.1, 'e1::2': 0.2 }, 'e1', 2)).toBe(0.3);
  });
});

describe('hoursStatus', () => {
  it('is ok at or above the target', () => {
    expect(hoursStatus(260, 260)).toEqual({ kind: 'ok', remaining: 0 });
    expect(hoursStatus(286, 260)).toEqual({ kind: 'ok', remaining: 0 });
  });

  it(`is near when fewer than ${HOURS_NEAR_THRESHOLD} hours remain`, () => {
    expect(hoursStatus(240, 260)).toEqual({ kind: 'near', remaining: 20 });
    expect(hoursStatus(230.5, 260)).toEqual({ kind: 'near', remaining: 29.5 });
  });

  it('is far otherwise', () => {
    expect(hoursStatus(230, 260)).toEqual({ kind: 'far', remaining: 30 });
    expect(hoursStatus(229, 260)).toEqual({ kind: 'far', remaining: 31 });
  });
});

describe('parseImportCell', () => {
  it('keeps the attendance codes in attendance mode', () => {
    expect(parseImportCell('حاضر', 'attendance', null)).toBe(1);
    expect(parseImportCell('9.5', 'attendance', null)).toBeNull();
  });

  it('reads hours, leave and absence in hours mode', () => {
    expect(parseImportCell('9.5', 'hours', 10)).toBe(9.5);
    expect(parseImportCell('1', 'hours', 10)).toBe(1);
    expect(parseImportCell('إجازة براتب', 'hours', 10)).toBe(-1);
    expect(parseImportCell('-2', 'hours', 10)).toBe(-2);
    expect(parseImportCell('غائب', 'hours', 10)).toBe(0);
    expect(parseImportCell('حاضر', 'hours', 10)).toBe(10);
    expect(parseImportCell('حاضر', 'hours', null)).toBe('skip-present');
    expect(parseImportCell('30', 'hours', 10)).toBeNull();
  });
});

describe('processImportRows in hours mode', () => {
  const header = ['الاسم', '1', '2', '3'];

  it('stores hours, leave and the default day for «حاضر»', () => {
    const { grid, result } = runImport([header, ['أحمد علي', '9.5', 'إجازة براتب', 'حاضر']], 'hours', 10);
    expect(grid).toEqual({ 'emp-1::1': 9.5, 'emp-1::2': -1, 'emp-1::3': 10 });
    expect(result.imported).toBe(3);
    expect(result.warnings).toEqual([]);
  });

  it('never stores «حاضر» as one hour when the app has no default day', () => {
    const { grid, result } = runImport([header, ['أحمد علي', 'حاضر', '8', 'حاضر']], 'hours', null);
    expect(grid).toEqual({ 'emp-1::2': 8 });
    expect(result.imported).toBe(1);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toContain('أحمد علي');
  });

  it('keeps attendance imports unchanged by default', () => {
    let grid: ShiftGrid = {};
    const setGrid = (update: ShiftGrid | ((prev: ShiftGrid) => ShiftGrid)) => {
      grid = typeof update === 'function' ? update(grid) : update;
    };
    const result = processImportRows([header, ['أحمد علي', 'حاضر', 'غائب', '9.5']], [1, 2, 3], new Map([['أحمد علي', 'emp-1']]), setGrid);
    expect(grid).toEqual({ 'emp-1::1': 1, 'emp-1::2': 0 });
    expect(result.imported).toBe(2);
    expect(result.warnings).toEqual([]);
  });
});
