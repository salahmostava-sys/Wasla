import { describe, expect, it } from 'vitest';
import {
  collectTierImportValidatedRows,
  compareTierRowsForSort,
  getTierFieldValue,
  mergeTierImportFailures,
  tierRowsMatchFilters,
} from './tierImport';
import type { AppRow, Employee, TierRow } from '@modules/employees/types/tier.types';

const HEADER_ROW = ['رقم الشريحة', 'المندوب', 'نوع الباقة', 'الحالة', 'المنصات', 'الملاحظات'];

const employees: Employee[] = [
  { id: 'e1', name: 'Ahmed Ali', sponsorship_status: null },
  { id: 'e2', name: 'Sara', sponsorship_status: null },
];

const apps: AppRow[] = [
  { id: 'a1', name: 'Jahez', brand_color: '#000', text_color: '#fff' },
  { id: 'a2', name: 'HungerStation', brand_color: '#111', text_color: '#fff' },
];

const empMap: Record<string, Employee> = Object.fromEntries(employees.map((e) => [e.id, e]));

const tier = (overrides: Partial<TierRow> = {}): TierRow => ({
  id: 't1',
  sim_number: '0500000000',
  employee_id: 'e1',
  package_type: 'باقة أساسية',
  renewal_date: '2026-03-01',
  delivery_status: 'delivered',
  app_ids: [],
  notes: null,
  created_at: '2026-03-01T00:00:00Z',
  ...overrides,
});

describe('getTierFieldValue', () => {
  it('reads an arbitrary field off the tier row', () => {
    expect(getTierFieldValue(tier({ package_type: 'باقة مميزة' }), 'package_type')).toBe('باقة مميزة');
  });
});

describe('collectTierImportValidatedRows', () => {
  it('maps a valid row to a create payload with the matched employee id', () => {
    const matrix = [HEADER_ROW, ['0501111111', 'Ahmed Ali', 'باقة أساسية', 'نعم', 'Jahez, HungerStation', 'شريحة احتياطية']];

    const { validatedRows, rowErrors } = collectTierImportValidatedRows(matrix, apps, employees);

    expect(rowErrors).toEqual([]);
    expect(validatedRows).toHaveLength(1);
    expect(validatedRows[0].payload).toMatchObject({
      sim_number: '0501111111',
      employee_id: 'e1',
      package_type: 'باقة أساسية',
      delivery_status: 'delivered',
      app_ids: ['a1', 'a2'],
      notes: 'شريحة احتياطية',
    });
  });

  it('skips a row that is entirely blank without an error', () => {
    const matrix = [HEADER_ROW, ['', '', '', '', '', '']];

    const { validatedRows, rowErrors } = collectTierImportValidatedRows(matrix, apps, employees);

    expect(validatedRows).toHaveLength(0);
    expect(rowErrors).toEqual([]);
  });

  it('reports a 1-indexed-plus-header row number when the employee name is missing', () => {
    const matrix = [HEADER_ROW, ['0501111111', '', 'باقة أساسية', '', '', '']];

    const { validatedRows, rowErrors } = collectTierImportValidatedRows(matrix, apps, employees);

    expect(validatedRows).toHaveLength(0);
    expect(rowErrors).toEqual(['سطر 2: اسم المندوب ونوع الباقة مطلوبان']);
  });

  it('reports the row number and the unmatched name when no employee matches', () => {
    const matrix = [HEADER_ROW, ['', 'Someone Unknown', 'باقة أساسية', '', '', '']];

    const { validatedRows, rowErrors } = collectTierImportValidatedRows(matrix, apps, employees);

    expect(validatedRows).toHaveLength(0);
    expect(rowErrors).toEqual(['سطر 2: لم يُعثر على مندوب «Someone Unknown»']);
  });

  it('stores a blank sim number as null rather than an empty string', () => {
    const matrix = [HEADER_ROW, ['', 'Ahmed Ali', 'باقة أساسية', '', '', '']];

    const { validatedRows } = collectTierImportValidatedRows(matrix, apps, employees);

    expect(validatedRows[0].payload.sim_number).toBeNull();
  });

  it('rejects a row with an unknown platform instead of silently dropping its relation', () => {
    const matrix = [HEADER_ROW, ['', 'Ahmed Ali', 'باقة أساسية', '', 'Jahez, NotARealApp', '']];

    const { validatedRows, rowErrors } = collectTierImportValidatedRows(matrix, apps, employees);

    expect(validatedRows).toEqual([]);
    expect(rowErrors).toEqual(['سطر 2: منصات غير معروفة: NotARealApp']);
  });

  it('rejects an unknown delivery status instead of silently marking the SIM delivered', () => {
    const matrix = [HEADER_ROW, ['', 'Ahmed Ali', 'باقة أساسية', 'maybe', 'Jahez', '']];

    const { validatedRows, rowErrors } = collectTierImportValidatedRows(matrix, apps, employees);

    expect(validatedRows).toEqual([]);
    expect(rowErrors).toEqual(['سطر 2: حالة غير معروفة: maybe']);
  });

  it('processes every data row and preserves the original row index for each', () => {
    const matrix = [
      HEADER_ROW,
      ['', 'Ahmed Ali', 'باقة أساسية', '', '', ''],
      ['', '', '', '', '', ''], // blank, skipped
      ['', 'Sara', 'باقة مميزة', '', '', ''],
    ];

    const { validatedRows } = collectTierImportValidatedRows(matrix, apps, employees);

    expect(validatedRows.map((r) => r.rowIndex)).toEqual([1, 3]);
  });
});

describe('tierRowsMatchFilters', () => {
  it('matches when the search text is empty regardless of status filter', () => {
    expect(tierRowsMatchFilters(tier(), '', 'all', empMap)).toBe(true);
  });

  it('matches the sim number', () => {
    expect(tierRowsMatchFilters(tier({ sim_number: '0509998888' }), '9998888', 'all', empMap)).toBe(true);
  });

  it('matches the employee name resolved through empMap, not the row itself', () => {
    expect(tierRowsMatchFilters(tier({ employee_id: 'e2' }), 'Sara', 'all', empMap)).toBe(true);
  });

  it('does not match when neither the sim number nor the employee name contains the search text', () => {
    expect(tierRowsMatchFilters(tier(), 'zzz-not-present', 'all', empMap)).toBe(false);
  });

  it('filters by delivery status when not "all"', () => {
    expect(tierRowsMatchFilters(tier({ delivery_status: 'delivered' }), '', 'not_delivered', empMap)).toBe(false);
    expect(tierRowsMatchFilters(tier({ delivery_status: 'delivered' }), '', 'delivered', empMap)).toBe(true);
  });

  it('requires both the search and the status filter to match', () => {
    const row = tier({ employee_id: 'e2', delivery_status: 'not_delivered' });
    expect(tierRowsMatchFilters(row, 'Sara', 'not_delivered', empMap)).toBe(true);
    expect(tierRowsMatchFilters(row, 'Sara', 'delivered', empMap)).toBe(false);
  });

  it('filters to delivered SIMs held by absconded riders when statusFilter is "absconded"', () => {
    const abscondedMap: Record<string, Employee> = {
      ...empMap,
      e3: { id: 'e3', name: 'Absconded Rider', sponsorship_status: 'absconded' },
    };
    expect(tierRowsMatchFilters(tier({ employee_id: 'e3', delivery_status: 'delivered' }), '', 'absconded', abscondedMap)).toBe(true);
    expect(tierRowsMatchFilters(tier({ employee_id: 'e3', delivery_status: 'not_delivered' }), '', 'absconded', abscondedMap)).toBe(false);
    expect(tierRowsMatchFilters(tier({ employee_id: 'e1', delivery_status: 'delivered' }), '', 'absconded', abscondedMap)).toBe(false);
  });
});

describe('compareTierRowsForSort', () => {
  it('sorts by employee_name resolved through empMap, not by employee_id', () => {
    const a = tier({ employee_id: 'e2' }); // Sara
    const b = tier({ employee_id: 'e1' }); // Ahmed Ali
    // Ahmed Ali < Sara alphabetically
    expect(compareTierRowsForSort(a, b, 'employee_name', 'asc', empMap)).toBeGreaterThan(0);
    expect(compareTierRowsForSort(b, a, 'employee_name', 'asc', empMap)).toBeLessThan(0);
  });

  it('sorts by an arbitrary tier field ascending', () => {
    const a = tier({ package_type: 'A' });
    const b = tier({ package_type: 'B' });
    expect(compareTierRowsForSort(a, b, 'package_type', 'asc', empMap)).toBeLessThan(0);
  });

  it('reverses the comparison for descending order', () => {
    const a = tier({ package_type: 'A' });
    const b = tier({ package_type: 'B' });
    expect(compareTierRowsForSort(a, b, 'package_type', 'desc', empMap)).toBeGreaterThan(0);
  });

  it('returns zero for equal values', () => {
    const a = tier({ package_type: 'A' });
    const b = tier({ package_type: 'A' });
    expect(compareTierRowsForSort(a, b, 'package_type', 'asc', empMap)).toBe(0);
  });
});

describe('mergeTierImportFailures', () => {
  it('counts every fulfilled result as a success', () => {
    const results: PromiseSettledResult<unknown>[] = [
      { status: 'fulfilled', value: undefined },
      { status: 'fulfilled', value: undefined },
    ];
    const validatedRows = results.map((_, i) => ({ rowIndex: i, payload: {} as never }));

    const success = mergeTierImportFailures(results, validatedRows, []);

    expect(success).toBe(2);
  });

  it('appends a row-numbered error for each rejected result without double-counting it as a success', () => {
    const results: PromiseSettledResult<unknown>[] = [
      { status: 'fulfilled', value: undefined },
      { status: 'rejected', reason: new Error('duplicate sim number') },
    ];
    const validatedRows = [
      { rowIndex: 0, payload: {} as never },
      { rowIndex: 4, payload: {} as never },
    ];
    const rowErrors: string[] = [];

    const success = mergeTierImportFailures(results, validatedRows, rowErrors);

    expect(success).toBe(1);
    expect(rowErrors).toEqual(['سطر 5: duplicate sim number']);
  });

  it('appends new errors after any pre-existing validation errors', () => {
    const results: PromiseSettledResult<unknown>[] = [{ status: 'rejected', reason: new Error('save failed') }];
    const validatedRows = [{ rowIndex: 2, payload: {} as never }];
    const rowErrors = ['سطر 1: اسم المندوب ونوع الباقة مطلوبان'];

    mergeTierImportFailures(results, validatedRows, rowErrors);

    expect(rowErrors).toEqual([
      'سطر 1: اسم المندوب ونوع الباقة مطلوبان',
      'سطر 3: save failed',
    ]);
  });
});
