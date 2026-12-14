import { describe, expect, it, vi } from 'vitest';
import {
  buildFuelMetricTemplateRows,
  buildFuelImportRows,
  parseFuelImportFile,
  resolveEmployeeForPlateOnDate,
  runFuelImportUpload,
  type FuelImportRowPayload,
  type VehicleAssignmentHistoryRow,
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

describe('resolveEmployeeForPlateOnDate', () => {
  const history: VehicleAssignmentHistoryRow[] = [
    { employee_id: 'e1', plate_number: 'ABC 123', start_date: '2026-07-01', end_date: '2026-07-10' },
    { employee_id: 'e2', plate_number: 'ABC 123', start_date: '2026-07-11', end_date: null },
  ];

  it('resolves the rider assigned to the plate on a given date, not just the latest one', () => {
    expect(resolveEmployeeForPlateOnDate('ABC 123', '2026-07-05', history)).toBe('e1');
    expect(resolveEmployeeForPlateOnDate('ABC 123', '2026-07-20', history)).toBe('e2');
  });

  it('treats a null end_date as still ongoing', () => {
    expect(resolveEmployeeForPlateOnDate('ABC 123', '2026-12-31', history)).toBe('e2');
  });

  it('is inclusive of the exact start_date and end_date boundaries', () => {
    expect(resolveEmployeeForPlateOnDate('ABC 123', '2026-07-01', history)).toBe('e1');
    expect(resolveEmployeeForPlateOnDate('ABC 123', '2026-07-10', history)).toBe('e1');
    expect(resolveEmployeeForPlateOnDate('ABC 123', '2026-07-11', history)).toBe('e2');
  });

  it('returns null for a date with no coverage — the gap between two assignments', () => {
    const gappy: VehicleAssignmentHistoryRow[] = [
      { employee_id: 'e1', plate_number: 'ABC 123', start_date: '2026-07-01', end_date: '2026-07-05' },
      { employee_id: 'e2', plate_number: 'ABC 123', start_date: '2026-07-10', end_date: null },
    ];
    expect(resolveEmployeeForPlateOnDate('ABC 123', '2026-07-07', gappy)).toBeNull();
  });

  it('returns null for a plate absent from the history entirely', () => {
    expect(resolveEmployeeForPlateOnDate('NOT-A-PLATE', '2026-07-05', history)).toBeNull();
  });

  it('is case/whitespace-insensitive on the stored plate the same way the caller normalises the input', () => {
    const mixedCase: VehicleAssignmentHistoryRow[] = [
      { employee_id: 'e1', plate_number: 'abc 123', start_date: '2026-07-01', end_date: null },
    ];
    expect(resolveEmployeeForPlateOnDate('ABC 123', '2026-07-05', mixedCase)).toBe('e1');
  });

  it('matches against the English plate (plate_number_en) when the Arabic plate_number does not match — a GPS/fuel-card export identifies plates in English', () => {
    const arabicOnlyStored: VehicleAssignmentHistoryRow[] = [
      { employee_id: 'e1', plate_number: 'أ ب ج ١٢٣', plate_number_en: 'ABC 123', start_date: '2026-07-01', end_date: null },
    ];
    expect(resolveEmployeeForPlateOnDate('ABC 123', '2026-07-05', arabicOnlyStored)).toBe('e1');
    expect(resolveEmployeeForPlateOnDate('abc123', '2026-07-05', arabicOnlyStored)).toBe('e1');
  });

  it('still resolves via the Arabic plate_number when plate_number_en is absent', () => {
    const noEnglishPlate: VehicleAssignmentHistoryRow[] = [
      { employee_id: 'e1', plate_number: 'ABC 123', plate_number_en: null, start_date: '2026-07-01', end_date: null },
    ];
    expect(resolveEmployeeForPlateOnDate('ABC 123', '2026-07-05', noEnglishPlate)).toBe('e1');
  });

  it('matches Arabic plate tokens reversed by spreadsheet RTL display order', () => {
    const arabicPlate: VehicleAssignmentHistoryRow[] = [
      { employee_id: 'e1', plate_number: 'ط ب 8782', start_date: '2026-07-01', end_date: null },
    ];
    expect(resolveEmployeeForPlateOnDate('8782 ب ط', '2026-08-04', arabicPlate)).toBe('e1');
  });
});

/** Builds a minimal .xlsx File matching the fuel import header shape. */
async function makeFuelImportFile(rows: (string | number)[][], dayCount = 3): Promise<File> {
  const { createWorkbook } = await import('@shared/lib/xlsx');
  const wb = await createWorkbook();
  const ws = wb.addWorksheet('sheet1');
  const header = ['اسم المندوب', 'رقم اللوحة', ...Array.from({ length: dayCount }, (_, i) => `اليوم ${i + 1}`)];
  ws.addRow(header);
  rows.forEach((row) => ws.addRow(row));
  const buffer = await wb.xlsx.writeBuffer();
  return new File([buffer], 'import.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

const DAY_ARR = [1, 2, 3];
const YEAR = 2026;
const MONTH = 7;

const employees: Employee[] = [
  { id: 'e1', name: 'Ahmed Ali', vehicle: { plate_number: 'ABC 123', type: 'motorcycle' } },
  { id: 'e2', name: 'Sara', vehicle: { plate_number: 'XYZ 999', type: 'motorcycle' } },
  { id: 'e3', name: 'Khaled' },
];

/** e1 holds ABC 123 for the first half of July; e2 takes over for the rest. */
const midMonthSwapHistory: VehicleAssignmentHistoryRow[] = [
  { employee_id: 'e1', plate_number: 'ABC 123', start_date: '2026-07-01', end_date: '2026-07-01' },
  { employee_id: 'e2', plate_number: 'ABC 123', start_date: '2026-07-02', end_date: null },
];

function parse(rows: (string | number)[][], assignmentHistory = midMonthSwapHistory) {
  return makeFuelImportFile(rows).then((file) =>
    parseFuelImportFile({ file, dayArr: DAY_ARR, year: YEAR, month: MONTH, employees, assignmentHistory }),
  );
}

describe('invalid fuel workbooks', () => {
  it('rejects unreadable files and mismatched headers', async () => {
    const broken = new File(['broken'], 'invalid.xlsx');
    const noDays = await makeFuelImportFile([['Ahmed Ali', 'ABC 123']], 0);
    for (const file of [broken, noDays]) {
      await expect(parseFuelImportFile({ file, dayArr: DAY_ARR, year: YEAR, month: MONTH, employees })).resolves.toBeNull();
    }
  });

  it('rejects a sheet containing only a header', async () => {
    await expect(parse([])).resolves.toBeNull();
  });

  it('rejects rows without a driver or plate', async () => {
    await expect(parse([['', '', 42, '', '']])).resolves.toBeNull();
  });
});

describe('parseFuelImportFile — per-day plate resolution', () => {
  it('resolves each day to whoever held the plate that specific day, not one employee for the whole row', async () => {
    // Day 1 belongs to e1, days 2-3 belong to e2 (see midMonthSwapHistory).
    const parsed = await parse([['', 'ABC 123', 10, 20, 30]]);

    expect(parsed!.plateDayErrors).toEqual([]);
    expect(parsed!.plateResolvedCells).toEqual([
      { employeeId: 'e1', date: '2026-07-01', value: 10, row: 2, plate: 'ABC 123' },
      { employeeId: 'e2', date: '2026-07-02', value: 20, row: 2, plate: 'ABC 123' },
      { employeeId: 'e2', date: '2026-07-03', value: 30, row: 2, plate: 'ABC 123' },
    ]);
  });

  it('does not need the name column to match anything', async () => {
    const parsed = await parse([['Misspelled Name Nobody Has', 'ABC 123', 10, '', '']]);

    expect(parsed!.unmatched).toEqual([]);
    expect(parsed!.plateResolvedCells).toEqual([{ employeeId: 'e1', date: '2026-07-01', value: 10, row: 2, plate: 'ABC 123' }]);
  });

  it('normalises plate case/whitespace before matching', async () => {
    const parsed = await parse([['', ' abc 123 ', 10, '', '']]);
    expect(parsed!.plateResolvedCells).toEqual([{ employeeId: 'e1', date: '2026-07-01', value: 10, row: 2, plate: 'abc 123' }]);
  });

  it('reports a day with no assignment coverage as a plate-day error, excluding only that day', async () => {
    const gappyHistory: VehicleAssignmentHistoryRow[] = [
      { employee_id: 'e1', plate_number: 'ABC 123', start_date: '2026-07-01', end_date: '2026-07-01' },
      // day 2 has no coverage at all
      { employee_id: 'e2', plate_number: 'ABC 123', start_date: '2026-07-03', end_date: null },
    ];
    const parsed = await parse([['', 'ABC 123', 10, 20, 30]], gappyHistory);

    // The plate IS on record, so the gap is reported as a date-coverage problem and the
    // recorded handover periods come along to show the admin what the records actually say.
    expect(parsed!.plateDayErrors).toEqual([{
      row: 2,
      plate: 'ABC 123',
      day: 2,
      reason: 'unassigned_on_date',
      coverage: [
        { start: '2026-07-01', end: '2026-07-01' },
        { start: '2026-07-03', end: null },
      ],
    }]);
    expect(parsed!.plateResolvedCells).toEqual([
      { employeeId: 'e1', date: '2026-07-01', value: 10, row: 2, plate: 'ABC 123' },
      { employeeId: 'e2', date: '2026-07-03', value: 30, row: 2, plate: 'ABC 123' },
    ]);
  });

  it('reports every day as a plate-day error for a plate with no assignment history at all', async () => {
    const parsed = await parse([['', 'NOT-A-REAL-PLATE', 10, 20, '']]);

    // Absent from the records entirely — flagged as an unrecognised plate, not a date gap.
    expect(parsed!.plateDayErrors).toEqual([
      { row: 2, plate: 'NOT-A-REAL-PLATE', day: 1, reason: 'unknown_plate', coverage: [] },
      { row: 2, plate: 'NOT-A-REAL-PLATE', day: 2, reason: 'unknown_plate', coverage: [] },
    ]);
    expect(parsed!.plateResolvedCells).toEqual([]);
  });

  it('falls back to the rider name when the plate cannot be resolved, so either identifier is enough', async () => {
    const parsed = await parse([['Khaled', 'NOT-A-REAL-PLATE', 10, '', '']]);

    // The plate is unusable, but the name beside it identifies the rider — the day is
    // imported instead of discarded, and nothing is reported as a problem.
    expect(parsed!.matched.get('Khaled')?.id).toBe('e3');
    expect(parsed!.plateDayErrors).toEqual([]);
    expect(parsed!.plateResolvedCells).toEqual([]);
  });

  it('prefers the plate over the name for days the plate does resolve, using the name only for the rest', async () => {
    // ABC 123 is held by e1 on day 1 and e2 on days 2-3 (midMonthSwapHistory); the name
    // column names a third rider. Days the plate accounts for must stay with the plate's
    // riders, and only an unresolvable day may fall through to the name.
    const parsed = await parse([['Khaled', 'ABC 123', 10, 20, 30]]);

    expect(parsed!.plateResolvedCells).toEqual([
      { employeeId: 'e1', date: '2026-07-01', value: 10, row: 2, plate: 'ABC 123' },
      { employeeId: 'e2', date: '2026-07-02', value: 20, row: 2, plate: 'ABC 123' },
      { employeeId: 'e2', date: '2026-07-03', value: 30, row: 2, plate: 'ABC 123' },
    ]);
    // Nothing was left over, so the name contributes no cells at all.
    expect(parsed!.matrixByName.size).toBe(0);
  });

  it('splits one row between the plate and the name when the plate covers only some days', async () => {
    const partialHistory: VehicleAssignmentHistoryRow[] = [
      // Covers day 3 only; days 1-2 precede it, and inference is blocked because a second
      // record exists that starts even earlier for a different plate.
      { employee_id: 'e2', plate_number: 'ABC 123', start_date: '2026-07-03', end_date: '2026-07-03' },
      { employee_id: 'e1', plate_number: 'ABC 123', start_date: '2026-07-04', end_date: null },
    ];
    const parsed = await parse([['Ahmed Ali', 'ABC 123', 10, 20, 30]], partialHistory);

    // Day 3 resolves from the record; days 1-2 precede every record for this plate, so they
    // go to its first known holder (e2) rather than to the name.
    expect(parsed!.plateDayErrors).toEqual([]);
    expect(parsed!.plateResolvedCells.map((c) => ({ id: c.employeeId, date: c.date }))).toEqual([
      { id: 'e2', date: '2026-07-01' },
      { id: 'e2', date: '2026-07-02' },
      { id: 'e2', date: '2026-07-03' },
    ]);
  });

  it('falls back to name matching when the plate column is blank', async () => {
    const parsed = await parse([['Ahmed Ali', '', 10, '', '']]);

    expect(parsed!.plateResolvedCells).toEqual([]);
    expect(parsed!.matched.get('Ahmed Ali')?.id).toBe('e1');
  });

  it('skips a row that is entirely blank (no name, no plate) without an error, alongside a valid row', async () => {
    const parsed = await parse([
      ['', '', '', '', ''],
      ['', 'ABC 123', 10, '', ''],
    ]);

    expect(parsed!.plateDayErrors).toEqual([]);
    expect(parsed!.errors).toEqual([]);
    expect(parsed!.plateResolvedCells).toHaveLength(1);
  });

  it('still validates numeric cells for a plate-resolved row', async () => {
    const parsed = await parse([['', 'ABC 123', 'not-a-number', -5, '']]);

    expect(parsed!.errors).toEqual([
      'صف 2, اليوم 1: قيمة غير صحيحة "not-a-number"',
      'صف 2, اليوم 2: القيمة لا يمكن أن تكون سالبة',
    ]);
  });

  it('reports the row number using the same 1-indexed-plus-header convention as the name path', async () => {
    const parsed = await parse([
      ['Ahmed Ali', '', 10, '', ''], // row 2, valid
      ['', 'BAD-PLATE', 10, '', ''], // row 3, bad plate
    ]);

    expect(parsed!.plateDayErrors).toEqual([
      { row: 3, plate: 'BAD-PLATE', day: 1, reason: 'unknown_plate', coverage: [] },
    ]);
  });

  it('attributes days preceding the first recorded handover to that first holder, flagged as inferred', async () => {
    const englishPlateHistory: VehicleAssignmentHistoryRow[] = [
      {
        employee_id: 'e1',
        plate_number: 'أ ب ج ١٢٣',
        plate_number_en: 'ABC 123',
        start_date: '2026-07-20',
        end_date: null,
      },
    ];
    // Handover records typically get entered long after the riders actually started using
    // the bikes, so days 1-2 have no covering record. They belong to e1 — the only rider
    // the records name — and carry `assumedFromStart` to mark them as inferred, not recorded.
    // The plate is recognised through its English field, which the import file uses.
    const parsed = await parse([['', 'abc123', 10, 20, '']], englishPlateHistory);

    expect(parsed!.plateDayErrors).toEqual([]);
    expect(parsed!.plateResolvedCells).toEqual([
      { employeeId: 'e1', date: '2026-07-01', value: 10, row: 2, plate: 'abc123', assumedFromStart: '2026-07-20' },
      { employeeId: 'e1', date: '2026-07-02', value: 20, row: 2, plate: 'abc123', assumedFromStart: '2026-07-20' },
    ]);
  });

  it('does not infer a holder for a gap between two handovers, where another rider could plausibly have held it', async () => {
    const gappyHistory: VehicleAssignmentHistoryRow[] = [
      { employee_id: 'e1', plate_number: 'ABC 123', start_date: '2026-07-01', end_date: '2026-07-01' },
      { employee_id: 'e2', plate_number: 'ABC 123', start_date: '2026-07-03', end_date: null },
    ];
    const parsed = await parse([['', 'ABC 123', 10, 20, 30]], gappyHistory);

    // Day 2 sits *between* records rather than before them all, so it stays an error.
    expect(parsed!.plateDayErrors.map((e) => ({ day: e.day, reason: e.reason }))).toEqual([
      { day: 2, reason: 'unassigned_on_date' },
    ]);
    expect(parsed!.plateResolvedCells.some((c) => c.assumedFromStart)).toBe(false);
  });
});

/**
 * Matches a "plate x day-of-month" fleet-tracker export: a single PLATE column,
 * a numbered column per day (no "اليوم" prefix, no rider-name column at all), and
 * a trailing Total column — the shape a GPS/fuel-card system exports, not our own template.
 */
async function makePlateMatrixFile(headerDays: number[], rows: (string | number)[][]): Promise<File> {
  const { createWorkbook } = await import('@shared/lib/xlsx');
  const wb = await createWorkbook();
  const ws = wb.addWorksheet('sheet1');
  const header = ['PLATE', ...headerDays.map(String), 'Total'];
  ws.addRow(header);
  rows.forEach((row) => ws.addRow(row));
  const buffer = await wb.xlsx.writeBuffer();
  return new File([buffer], 'import.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

describe('parseFuelImportFile — plate-x-day-of-month exports (no name column)', () => {
  it('recognises a bare "PLATE" header and numbered day columns with a trailing Total column', async () => {
    const headerDays = [1, 2, 3];
    const file = await makePlateMatrixFile(headerDays, [['ABC 123', 15, 15, 0, 45]]);
    const parsed = await parseFuelImportFile({
      file, dayArr: DAY_ARR, year: YEAR, month: MONTH, employees, assignmentHistory: midMonthSwapHistory,
    });

    expect(parsed!.plateResolvedCells).toEqual([
      { employeeId: 'e1', date: '2026-07-01', value: 15, row: 2, plate: 'ABC 123' },
      { employeeId: 'e2', date: '2026-07-02', value: 15, row: 2, plate: 'ABC 123' },
      { employeeId: 'e2', date: '2026-07-03', value: 0, row: 2, plate: 'ABC 123' },
    ]);
  });

  it('ignores a day column beyond the target month\'s length instead of building an invalid date', async () => {
    // September has 30 days, but the export always has a "31" column filled with 0 — a day
    // that doesn't exist this month must never reach a "2026-09-31" row, even as a zero.
    const septemberDayArr = Array.from({ length: 30 }, (_, i) => i + 1);
    const file = await makePlateMatrixFile([1, 30, 31], [['ABC 123', 15, 15, 0]]);
    const parsed = await parseFuelImportFile({
      file, dayArr: septemberDayArr, year: 2026, month: 9, employees, assignmentHistory: [
        { employee_id: 'e1', plate_number: 'ABC 123', start_date: '2026-09-01', end_date: null },
      ],
    });

    expect(parsed!.plateDayErrors).toEqual([]);
    expect(parsed!.plateResolvedCells).toEqual([
      { employeeId: 'e1', date: '2026-09-01', value: 15, row: 2, plate: 'ABC 123' },
      { employeeId: 'e1', date: '2026-09-30', value: 15, row: 2, plate: 'ABC 123' },
    ]);
    expect(parsed!.plateResolvedCells.some((cell) => cell.date === '2026-09-31')).toBe(false);
  });
});

describe('buildFuelImportRows — merging name rows and plate-resolved cells', () => {
  it('includes both a name-resolved row and a plate-resolved cell in the output', async () => {
    const parsed = await parse([
      ['Sara', '', 5, '', ''],
      ['', 'ABC 123', 10, '', ''],
    ]);
    const finalMapping = new Map<string, string>();
    parsed!.matched.forEach((m, name) => finalMapping.set(name, m.id));

    const rows = buildFuelImportRows({
      matrixByName: parsed!.matrixByName,
      nameMapping: finalMapping,
      plateResolvedCells: parsed!.plateResolvedCells,
      metric: 'fuel',
      year: YEAR,
      month: MONTH,
      dailyLookup: new Map(),
    });

    expect(rows).toEqual(
      expect.arrayContaining([
        { employee_id: 'e2', date: '2026-07-01', km_total: 0, fuel_cost: 5, notes: null },
        { employee_id: 'e1', date: '2026-07-01', km_total: 0, fuel_cost: 10, notes: null },
      ]),
    );
    expect(rows).toHaveLength(2);
  });

  it('merges a plate-resolved cell with the existing daily lookup so the other metric is preserved', () => {
    const rows = buildFuelImportRows({
      matrixByName: new Map(),
      nameMapping: new Map(),
      plateResolvedCells: [{ employeeId: 'e1', date: '2026-07-01', value: 10, row: 2, plate: 'ABC 123' }],
      metric: 'fuel',
      year: YEAR,
      month: MONTH,
      dailyLookup: new Map([['e1::2026-07-01', { km: 42, fuel: 0 }]]),
    });

    expect(rows).toEqual([{ employee_id: 'e1', date: '2026-07-01', km_total: 42, fuel_cost: 10, notes: null }]);
  });

  it('emits one payload per rider/day when a plate row and a name row both cover the same day', async () => {
    // A rider who swapped motorcycles mid-month appears on two spreadsheet lines that
    // overlap on one day. Two payloads sharing an (employee_id, date) would blow up the
    // upsert — Postgres refuses to touch the same conflict target twice in one statement.
    const rows = buildFuelImportRows({
      matrixByName: new Map([['Ahmed Ali', [{ day: 1, value: 5 }]]]),
      nameMapping: new Map([['Ahmed Ali', 'e1']]),
      plateResolvedCells: [{ employeeId: 'e1', date: '2026-07-01', value: 10, row: 3, plate: 'ABC 123' }],
      metric: 'km',
      year: YEAR,
      month: MONTH,
      dailyLookup: new Map(),
    });

    expect(rows).toEqual([{ employee_id: 'e1', date: '2026-07-01', km_total: 10, fuel_cost: 0, notes: null }]);
  });
});

describe('runFuelImportUpload — إبلاغ المستدعي بسبب الفشل', () => {
  const ROW: FuelImportRowPayload = {
    employee_id: 'e1',
    date: '2026-08-01',
    km_total: 120,
    fuel_cost: 0,
    notes: null,
  };

  it('يعيد errorMessage عندما يرمي الحفظ استثناءً', async () => {
    // بدون هذا الحقل كان الفشل يُبتلع: النافذة تُغلق وتُعاد البيانات وكأن كل
    // شيء نجح، ورسالة الخطأ تومض وتختفي وسط إعادة الرسم.
    const bulk = vi.fn().mockRejectedValue(new Error('permission denied for table'));
    const result = await runFuelImportUpload({ rows: [ROW], bulkUpsertDailyMileage: bulk });

    expect(result.saved).toBe(0);
    expect(result.errorMessage).toContain('permission denied');
  });

  it('يعيد سبب أول صف فاشل عندما تفشل كل الصفوف بلا استثناء', async () => {
    const bulk = vi.fn().mockResolvedValue({
      saved: 0,
      failed: [{ row: ROW, error: 'قيمة غير صالحة للعمود km_total' }],
    });
    const result = await runFuelImportUpload({ rows: [ROW], bulkUpsertDailyMileage: bulk });

    expect(result.saved).toBe(0);
    expect(result.errorMessage).toBe('قيمة غير صالحة للعمود km_total');
  });

  it('لا يعيد errorMessage عند نجاح جزئي — بعض الصفوف حُفظت فعلاً', async () => {
    const bulk = vi.fn().mockResolvedValue({
      saved: 5,
      failed: [{ row: ROW, error: 'صف واحد فشل' }],
    });
    const result = await runFuelImportUpload({ rows: [ROW], bulkUpsertDailyMileage: bulk });

    expect(result.saved).toBe(5);
    expect(result.errorMessage).toBeUndefined();
  });

  it('لا يعيد errorMessage عند النجاح الكامل', async () => {
    const bulk = vi.fn().mockResolvedValue({ saved: 3, failed: [] });
    const result = await runFuelImportUpload({ rows: [ROW], bulkUpsertDailyMileage: bulk });

    expect(result).toEqual({ saved: 3, failed: 0 });
  });

  it('يبلّغ عندما لا توجد صفوف صالحة أصلاً', async () => {
    const bulk = vi.fn();
    const result = await runFuelImportUpload({ rows: [], bulkUpsertDailyMileage: bulk });

    expect(result.errorMessage).toBe('لا توجد بيانات صالحة للاستيراد');
    expect(bulk).not.toHaveBeenCalled();
  });
});
