import { describe, expect, it } from 'vitest';
import {
  buildMotorcycleImportColumnMap,
  buildMotorcycleRowsFromMatrix,
  normalizeHeaderKey,
} from '@modules/vehicles/lib/import';

describe('normalizeHeaderKey', () => {
  it('trims, lowercases and collapses whitespace', () => {
    expect(normalizeHeaderKey('  Plate   Number  ')).toBe('plate number');
  });

  it('strips a leading BOM left by Excel exports', () => {
    expect(normalizeHeaderKey('﻿رقم اللوحة')).toBe('رقم اللوحة');
  });
});

describe('buildMotorcycleImportColumnMap', () => {
  it('errors when no plate column is present', () => {
    const result = buildMotorcycleImportColumnMap(['الماركة', 'الموديل']);
    expect(result).toHaveProperty('error');
  });

  it.each(['رقم اللوحة ar', 'رقم اللوحة', 'plate_number'])(
    'accepts %j as the plate column',
    (header) => {
      const result = buildMotorcycleImportColumnMap([header]);
      expect(result).not.toHaveProperty('error');
      if ('byKey' in result) expect(result.byKey.plate_number).toBe(0);
    },
  );

  it('does not require the template column order', () => {
    const result = buildMotorcycleImportColumnMap(['الماركة', 'الحالة', 'رقم اللوحة']);
    expect('byKey' in result).toBe(true);
    if (!('byKey' in result)) return;
    expect(result.byKey.plate_number).toBe(2);
    expect(result.byKey.brand).toBe(0);
    expect(result.byKey.status).toBe(1);
  });

  it('maps -1 for optional columns that are absent', () => {
    const result = buildMotorcycleImportColumnMap(['رقم اللوحة']);
    if (!('byKey' in result)) throw new Error('expected a column map');
    expect(result.byKey.notes).toBe(-1);
  });

  it.each(['المندوب', 'current_rider', 'rider'])(
    'resolves the rider column via alias %j',
    (alias) => {
      const result = buildMotorcycleImportColumnMap(['رقم اللوحة', alias]);
      if (!('byKey' in result)) throw new Error('expected a column map');
      expect(result.byKey.current_rider).toBe(1);
    },
  );

  it('keeps the first index when a header is duplicated', () => {
    const result = buildMotorcycleImportColumnMap(['رقم اللوحة', 'الماركة', 'الماركة']);
    if (!('byKey' in result)) throw new Error('expected a column map');
    expect(result.byKey.brand).toBe(1);
  });
});

describe('buildMotorcycleRowsFromMatrix', () => {
  it('skips the header row and projects onto canonical keys', () => {
    const matrix = [
      ['رقم اللوحة', 'الماركة'],
      ['أ ب ج 1234', 'Honda'],
      ['د ه و 5678', 'Yamaha'],
    ];
    const map = buildMotorcycleImportColumnMap(matrix[0]);
    if (!('byKey' in map)) throw new Error('expected a column map');

    const rows = buildMotorcycleRowsFromMatrix(matrix, map.byKey);
    expect(rows).toHaveLength(2);
    expect(rows[0].plate_number).toBe('أ ب ج 1234');
    expect(rows[0].brand).toBe('Honda');
    expect(rows[1].plate_number).toBe('د ه و 5678');
  });

  it('fills absent columns and short rows with an empty string', () => {
    const matrix = [['رقم اللوحة', 'الماركة'], ['أ ب ج 1234']];
    const map = buildMotorcycleImportColumnMap(matrix[0]);
    if (!('byKey' in map)) throw new Error('expected a column map');

    const rows = buildMotorcycleRowsFromMatrix(matrix, map.byKey);
    expect(rows[0].brand).toBe('');
    expect(rows[0].notes).toBe('');
  });

  it('tolerates non-array rows without throwing', () => {
    const map = buildMotorcycleImportColumnMap(['رقم اللوحة']);
    if (!('byKey' in map)) throw new Error('expected a column map');

    const rows = buildMotorcycleRowsFromMatrix([['رقم اللوحة'], null as never], map.byKey);
    expect(rows[0].plate_number).toBe('');
  });
});
