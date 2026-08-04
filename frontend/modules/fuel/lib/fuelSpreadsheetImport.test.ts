import { describe, expect, it } from 'vitest';
import {
  buildFuelMetricTemplateRows,
  buildFuelImportRows,
  buildPlateToEmployeeIndex,
  parseFuelImportFile,
} from './fuelSpreadsheetImport';
import type { Employee } from '@modules/fuel/types/fuel.types';

describe('buildFuelMetricTemplateRows', () => {
  it('prefills every rider with their current plate and metric values for each day', () => {
    expect(buildFuelMetricTemplateRows(
      [1, 2, 3],
      [
        { id: 'employee-1', name: 'أحمد محمد', vehicle: { plate_number: 'أ ب ج 123', type: 'motorcycle' } },
        { id: 'employee-2', name: 'خالد علي' },
      ],
      'fuel',
      [
        {
          id: 'row-1',
          employee_id: 'employee-1',
          date: '2026-07-02',
          km_total: 120,
          fuel_cost: 45,
          notes: null,
        },
      ],
    )).toEqual([
      ['اسم المندوب', 'رقم اللوحة', 'اليوم 1', 'اليوم 2', 'اليوم 3'],
      ['أحمد محمد', 'أ ب ج 123', '', 45, ''],
      ['خالد علي', '', '', '', ''],
    ]);
  });
});

describe('buildPlateToEmployeeIndex', () => {
  const employees: Employee[] = [
    { id: 'e1', name: 'Ahmed', vehicle: { plate_number: 'ABC 123', type: 'motorcycle' } },
    { id: 'e2', name: 'Sara', vehicle: { plate_number: 'XYZ 999', type: 'motorcycle' } },
    { id: 'e3', name: 'Khaled' }, // no assigned vehicle
  ];

  it('maps each plate to its currently-assigned rider', () => {
    const index = buildPlateToEmployeeIndex(employees);
    expect(index.get('ABC 123')).toBe('e1');
    expect(index.get('XYZ 999')).toBe('e2');
  });

  it('normalises case and surrounding whitespace, so "abc 123" and " ABC 123 " both match', () => {
    const index = buildPlateToEmployeeIndex(employees);
    expect(index.get('abc 123'.trim().toUpperCase())).toBe('e1');
  });

  it('skips employees with no assigned vehicle', () => {
    const index = buildPlateToEmployeeIndex(employees);
    expect(index.size).toBe(2);
  });
});

/** Builds a minimal .xlsx File matching the fuel import header shape. */
async function makeFuelImportFile(rows: (string | number)[][], dayCount = 3): Promise<File> {
  const { loadXlsx } = await import('@shared/lib/xlsx');
  const XLSX = await loadXlsx();
  const header = ['اسم المندوب', 'رقم اللوحة', ...Array.from({ length: dayCount }, (_, i) => `اليوم ${i + 1}`)];
  const ws = XLSX.utils.aoa_to_sheet([header, ...rows]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'sheet1');
  const buffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  return new File([buffer], 'import.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

const DAY_ARR = [1, 2, 3];

const employees: Employee[] = [
  { id: 'e1', name: 'Ahmed Ali', vehicle: { plate_number: 'ABC 123', type: 'motorcycle' } },
  { id: 'e2', name: 'Sara', vehicle: { plate_number: 'XYZ 999', type: 'motorcycle' } },
  { id: 'e3', name: 'Khaled' },
];

describe('parseFuelImportFile — plate resolution', () => {
  it('resolves a row by plate number without needing the name to match anything', async () => {
    const file = await makeFuelImportFile([
      ['Misspelled Name Nobody Has', 'ABC 123', 10, 20, ''],
    ]);
    const parsed = await parseFuelImportFile({ file, dayArr: DAY_ARR, employees });

    expect(parsed).not.toBeNull();
    expect(parsed!.plateErrors).toEqual([]);
    expect(parsed!.unmatched).toEqual([]);
    expect([...parsed!.plateResolved.values()]).toEqual(['e1']);
  });

  it('normalises plate case/whitespace before matching', async () => {
    const file = await makeFuelImportFile([
      ['', ' abc 123 ', 10, '', ''],
    ]);
    const parsed = await parseFuelImportFile({ file, dayArr: DAY_ARR, employees });

    expect(parsed!.plateErrors).toEqual([]);
    expect([...parsed!.plateResolved.values()]).toEqual(['e1']);
  });

  it('reports an unresolved plate as a plate error, not a silent skip or a name-match fallback', async () => {
    const file = await makeFuelImportFile([
      ['Khaled', 'NOT-A-REAL-PLATE', 10, '', ''],
    ]);
    const parsed = await parseFuelImportFile({ file, dayArr: DAY_ARR, employees });

    expect(parsed!.plateErrors).toEqual([{ row: 2, plate: 'NOT-A-REAL-PLATE' }]);
    // Must not fall back to fuzzy-matching "Khaled" once a plate was given and failed.
    expect(parsed!.unmatched).toEqual([]);
    expect(parsed!.plateResolved.size).toBe(0);
  });

  it('prioritises the plate over the name when both are present and the plate resolves', async () => {
    const file = await makeFuelImportFile([
      ['Sara', 'ABC 123', 10, '', ''], // name says Sara, plate says Ahmed's motorcycle
    ]);
    const parsed = await parseFuelImportFile({ file, dayArr: DAY_ARR, employees });

    expect([...parsed!.plateResolved.values()]).toEqual(['e1']);
    expect(parsed!.matched.size).toBe(0);
  });

  it('falls back to name matching when the plate column is blank', async () => {
    const file = await makeFuelImportFile([
      ['Ahmed Ali', '', 10, '', ''],
    ]);
    const parsed = await parseFuelImportFile({ file, dayArr: DAY_ARR, employees });

    expect(parsed!.plateResolved.size).toBe(0);
    expect(parsed!.matched.get('Ahmed Ali')?.id).toBe('e1');
  });

  it('skips a row that is entirely blank (no name, no plate) without an error, alongside a valid row', async () => {
    const file = await makeFuelImportFile([
      ['', '', '', '', ''],
      ['', 'ABC 123', 10, '', ''],
    ]);
    const parsed = await parseFuelImportFile({ file, dayArr: DAY_ARR, employees });

    expect(parsed!.plateErrors).toEqual([]);
    expect(parsed!.errors).toEqual([]);
    expect(parsed!.plateResolved.size).toBe(1);
  });

  it('still validates numeric cells for a plate-resolved row', async () => {
    const file = await makeFuelImportFile([
      ['', 'ABC 123', 'not-a-number', -5, ''],
    ]);
    const parsed = await parseFuelImportFile({ file, dayArr: DAY_ARR, employees });

    expect(parsed!.errors).toEqual([
      'صف 2, اليوم 1: قيمة غير صحيحة "not-a-number"',
      'صف 2, اليوم 2: القيمة لا يمكن أن تكون سالبة',
    ]);
  });

  it('reports the row number using the same 1-indexed-plus-header convention as the name path', async () => {
    const file = await makeFuelImportFile([
      ['Ahmed Ali', '', 10, '', ''], // row 2, valid
      ['', 'BAD-PLATE', 10, '', ''], // row 3, bad plate
    ]);
    const parsed = await parseFuelImportFile({ file, dayArr: DAY_ARR, employees });

    expect(parsed!.plateErrors).toEqual([{ row: 3, plate: 'BAD-PLATE' }]);
  });
});

describe('buildFuelImportRows — consuming a plate-resolved matrixByName', () => {
  it('builds the correct payload for a plate-resolved row key merged into nameMapping', async () => {
    const file = await makeFuelImportFile([
      ['', 'ABC 123', 10, 20, ''],
    ]);
    const parsed = await parseFuelImportFile({ file, dayArr: DAY_ARR, employees });
    const finalMapping = new Map<string, string>(parsed!.plateResolved);

    const rows = buildFuelImportRows({
      matrixByName: parsed!.matrixByName,
      nameMapping: finalMapping,
      metric: 'fuel',
      year: 2026,
      month: 7,
      dailyLookup: new Map(),
    });

    expect(rows).toEqual([
      { employee_id: 'e1', date: '2026-07-01', km_total: 0, fuel_cost: 10, notes: null },
      { employee_id: 'e1', date: '2026-07-02', km_total: 0, fuel_cost: 20, notes: null },
    ]);
  });
});
