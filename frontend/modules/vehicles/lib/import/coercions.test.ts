import { describe, expect, it } from 'vitest';
import { cell, parseBool, parseVehicleStatus, parseVehicleType } from '@modules/vehicles/lib/import';

describe('parseBool', () => {
  it('passes real booleans through', () => {
    expect(parseBool(true)).toBe(true);
    expect(parseBool(false)).toBe(false);
  });

  it.each(['1', 'true', 'TRUE', ' yes ', 'y', 'نعم'])('treats %j as true', (input) => {
    expect(parseBool(input)).toBe(true);
  });

  it.each(['0', 'false', 'no', 'لا', '', '  ', 'maybe'])('treats %j as false', (input) => {
    expect(parseBool(input)).toBe(false);
  });

  it('treats null/undefined as false', () => {
    expect(parseBool(null)).toBe(false);
    expect(parseBool(undefined)).toBe(false);
  });
});

describe('parseVehicleType', () => {
  it.each(['car', 'CAR', ' سيارة '])('maps %j to car', (input) => {
    expect(parseVehicleType(input)).toBe('car');
  });

  it.each(['motorcycle', 'bike', 'موتوسيكل', 'دباب', 'دراجة', 'موتور'])(
    'maps %j to motorcycle',
    (input) => {
      expect(parseVehicleType(input)).toBe('motorcycle');
    },
  );

  it('falls back to motorcycle for unknown or empty values', () => {
    expect(parseVehicleType('spaceship')).toBe('motorcycle');
    expect(parseVehicleType('')).toBe('motorcycle');
    expect(parseVehicleType(null)).toBe('motorcycle');
  });
});

describe('parseVehicleStatus', () => {
  it.each([
    ['نشطة', 'active'],
    ['نشط', 'active'],
    ['صيانة', 'maintenance'],
    ['خربان', 'breakdown'],
    ['إيجار', 'rental'],
    ['منتهي', 'ended'],
    ['غير نشطة', 'inactive'],
  ] as const)('maps Arabic %j to %j', (input, expected) => {
    expect(parseVehicleStatus(input)).toBe(expected);
  });

  it.each(['active', 'maintenance', 'breakdown', 'rental', 'inactive', 'ended'] as const)(
    'accepts the canonical status %j',
    (input) => {
      expect(parseVehicleStatus(input)).toBe(input);
    },
  );

  it('is case-insensitive and trims', () => {
    expect(parseVehicleStatus('  MAINTENANCE  ')).toBe('maintenance');
  });

  it('falls back to active for unknown or empty values', () => {
    expect(parseVehicleStatus('غير معروف')).toBe('active');
    expect(parseVehicleStatus('')).toBe('active');
    expect(parseVehicleStatus(undefined)).toBe('active');
  });
});

describe('cell', () => {
  it('returns the first non-empty candidate key', () => {
    const row = { plate_number: '', 'رقم اللوحة': 'أ ب ج 1234' };
    expect(cell(row, 'plate_number', 'رقم اللوحة')).toBe('أ ب ج 1234');
  });

  it('skips whitespace-only values', () => {
    expect(cell({ a: '   ', b: 'x' }, 'a', 'b')).toBe('x');
  });

  it('returns undefined when every candidate is missing or blank', () => {
    expect(cell({ a: '', b: null, c: undefined }, 'a', 'b', 'c', 'missing')).toBeUndefined();
  });

  it('preserves falsy-but-meaningful values like 0', () => {
    expect(cell({ year: 0 }, 'year')).toBe(0);
  });
});
