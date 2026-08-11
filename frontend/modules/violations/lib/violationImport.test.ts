import { describe, expect, it } from 'vitest';
import {
  buildViolationImportColumnMap,
  parseViolationImportMatrix,
  toIsoDate,
  toViolationReviewPayload,
  toViolationTime,
  type ParsedViolationImport,
} from './violationImport';
import type { VehicleAssignmentHistoryRow } from '@modules/fuel/lib/fuelSpreadsheetImport';

/** Header row exactly as the traffic-authority report exports it. */
const HEADERS = ['الرقم', 'التاريخ', 'الوقت', 'المدينة', 'المبلغ', 'الوصف', 'رقم اللوحة', 'ماركة المركبة', 'اسم المندوب', 'الحالة', 'ملاحظات'];

const row = (over: Partial<Record<string, unknown>> = {}) => [
  over.number ?? '6625766288',
  over.date ?? '2026-03-14',
  over.time ?? '0:00',
  over.city ?? 'جدة',
  over.amount ?? 113,
  over.description ?? 'تجاوز السرعة المحددة بأكثر من 10 الى 20 كم/س - رصد آلي',
  over.plate ?? '5504 أ د',
  over.brand ?? 'هوندا',
  over.employeeName ?? 'محمود محمد',
  over.status ?? 'تم السداد',
  over.notes ?? 'ابريل',
];

const history: VehicleAssignmentHistoryRow[] = [
  { employee_id: 'emp-mahmoud', plate_number: '5504 أ د', start_date: '2026-01-01', end_date: null },
];

const employees = [
  { id: 'emp-mahmoud', name: 'محمود محمد' },
  { id: 'emp-ahmed', name: 'أحمد سيد' },
];

const parse = (lines: unknown[][], over: Partial<Parameters<typeof parseViolationImportMatrix>[0]> = {}) =>
  parseViolationImportMatrix({ matrix: [HEADERS, ...lines], assignmentHistory: history, employees, ...over }) as ParsedViolationImport;

describe('buildViolationImportColumnMap', () => {
  it('maps every column of the official report', () => {
    expect(buildViolationImportColumnMap(HEADERS)).toEqual({
      number: 0, date: 1, time: 2, city: 3, amount: 4,
      description: 5, plate: 6, brand: 7, employeeName: 8, notes: 10,
    });
  });

  it('matches headers despite alef/taa-marbuta and spacing differences', () => {
    const map = buildViolationImportColumnMap(['رقم  المخالفه', 'تاريخ المخالفة', 'المبلغ', 'اللوحة']);
    expect(map).toMatchObject({ number: 0, date: 1, amount: 2, plate: 3 });
  });
});

describe('toViolationTime', () => {
  it('normalises compact and Excel-fraction time cells', () => {
    expect(toViolationTime(1744)).toBe('17:44');
    expect(toViolationTime(320)).toBe('03:20');
    expect(toViolationTime(25)).toBe('00:25');
    expect(toViolationTime(0.5)).toBe('12:00');
    expect(toViolationTime('0:00')).toBe('00:00');
  });
});

describe('toIsoDate', () => {
  it('accepts the shapes Excel produces for a date cell', () => {
    expect(toIsoDate('2026-03-14')).toBe('2026-03-14');
    expect(toIsoDate('2026-3-4')).toBe('2026-03-04');
    expect(toIsoDate('14/03/2026')).toBe('2026-03-14');
    expect(toIsoDate(new Date(2026, 2, 14))).toBe('2026-03-14');
  });

  it('returns null rather than guessing at unusable values', () => {
    expect(toIsoDate('')).toBeNull();
    expect(toIsoDate(null)).toBeNull();
    expect(toIsoDate('not a date')).toBeNull();
  });
});

describe('parseViolationImportMatrix', () => {
  it('attributes a ticket to whoever held the plate on that date and keeps every report field', () => {
    const parsed = parse([row()]);

    expect(parsed.issues).toEqual([]);
    expect(parsed.rows).toEqual([{
      row: 2,
      violationNumber: '6625766288',
      incidentDate: '2026-03-14',
      time: '00:00',
      city: 'جدة',
      amount: 113,
      description: 'تجاوز السرعة المحددة بأكثر من 10 الى 20 كم/س - رصد آلي',
      plateNumber: '5504 أ د',
      vehicleBrand: 'هوندا',
      notes: 'ابريل',
      employeeId: 'emp-mahmoud',
      resolvedBy: 'plate',
    }]);
  });

  it('falls back to the rider name when the plate was not assigned on that date', () => {
    // Ticket predates the handover, so the plate cannot place it — the name still can.
    const lateHistory: VehicleAssignmentHistoryRow[] = [
      { employee_id: 'emp-mahmoud', plate_number: '5504 أ د', start_date: '2026-06-01', end_date: null },
    ];
    const parsed = parse([row()], { assignmentHistory: lateHistory });

    expect(parsed.issues).toEqual([]);
    expect(parsed.rows[0]).toMatchObject({ employeeId: 'emp-mahmoud', resolvedBy: 'name' });
  });

  it('prefers the plate over the name, since the report names the vehicle not the rider', () => {
    // The name column says someone else; the plate record is authoritative for that date.
    const parsed = parse([row({ employeeName: 'أحمد سيد' })]);
    expect(parsed.rows[0]).toMatchObject({ employeeId: 'emp-mahmoud', resolvedBy: 'plate' });
  });

  it('skips a ticket number already stored instead of inserting it twice', () => {
    const parsed = parse([row()], { existingViolationNumbers: new Set(['6625766288']) });

    expect(parsed.rows).toEqual([]);
    expect(parsed.duplicates).toEqual([{ row: 2, violationNumber: '6625766288' }]);
  });

  it('skips a ticket number repeated within the same file', () => {
    const parsed = parse([row(), row()]);

    expect(parsed.rows).toHaveLength(1);
    expect(parsed.duplicates).toEqual([{ row: 3, violationNumber: '6625766288' }]);
  });

  it('keeps an unresolved rider in the review queue', () => {
    const parsed = parse([
      row({ number: 'C', plate: 'لوحة-مجهولة', employeeName: 'شخص غير معروف' }),
    ]);

    expect(parsed.issues).toEqual([]);
    expect(parsed.rows[0]).toMatchObject({ employeeId: null, resolvedBy: null, violationNumber: 'C' });
  });

  it('reports invalid rows with their reason rather than dropping them', () => {
    const parsed = parse([
      row({ number: '', date: '2026-03-14' }),
      row({ number: 'A', date: '' }),
      row({ number: 'B', amount: 0 }),
    ]);

    expect(parsed.rows).toEqual([]);
    expect(parsed.issues.map((i) => ({ row: i.row, reason: i.reason }))).toEqual([
      { row: 2, reason: 'missing_number' },
      { row: 3, reason: 'missing_date' },
      { row: 4, reason: 'missing_amount' },
    ]);
  });

  it('ignores a completely blank line', () => {
    const parsed = parse([[], row()]);
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.issues).toEqual([]);
  });

  it('rejects a sheet missing the columns needed to build a deduction', () => {
    expect(parseViolationImportMatrix({
      matrix: [['الرقم', 'المدينة'], ['1', 'جدة']], assignmentHistory: history, employees,
    })).toEqual({ error: 'header_mismatch' });

    expect(parseViolationImportMatrix({
      matrix: [HEADERS], assignmentHistory: history, employees,
    })).toEqual({ error: 'empty_file' });
  });
});

describe('toViolationReviewPayload', () => {
  it('keeps unresolved tickets assignable without creating a deduction', () => {
    const parsed = parse([row({ plate: 'لوحة-مجهولة', employeeName: 'غير معروف' })]);
    expect(toViolationReviewPayload(parsed.rows[0])).toMatchObject({
      violation_number: '6625766288',
      assigned_employee_id: null,
      assignment_source: null,
      violation_plate_number: 'لوحة-مجهولة',
    });
  });
});
