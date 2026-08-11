import { describe, expect, it } from 'vitest';
import {
  VIOLATION_COLUMNS,
  VIOLATION_IMPORT_TEMPLATE_HEADERS,
  buildViolationCellText,
  buildViolationExportRows,
} from './violationTableColumns';
import type { ViolationRecord } from '@modules/violations/types/violation.types';

const imported: ViolationRecord = {
  id: 'v1',
  employee_id: 'e1',
  employee_name: 'محمود محمد',
  national_id: null,
  violation_details: 'ابريل',
  incident_date: '2026-03-14',
  amount: 113,
  apply_month: '2026-03',
  status: 'approved',
  payment_status: 'unpaid',
  payroll_note: 'خصم مخالفة شهر مارس',
  linked_advance_id: null,
  violation_number: '6625766288',
  violation_time: '0:00',
  violation_city: 'جدة',
  violation_description: 'تجاوز السرعة المحددة',
  violation_plate_number: '5504 أ د',
  violation_vehicle_brand: 'هوندا',
};

/** A row from before the report columns existed: everything packed into the note. */
const legacy: ViolationRecord = {
  id: 'v2',
  employee_id: 'e2',
  employee_name: 'أحمد سيد',
  national_id: null,
  violation_details: 'مخالفة مرورية - لوحة: 1234 ب ج — مكان: مكة - دفعها نقداً',
  incident_date: '2026-05-30',
  amount: 500,
  apply_month: '2026-05',
  status: 'pending',
  payment_status: 'paid',
  linked_advance_id: null,
};

describe('buildViolationCellText', () => {
  it('uses the real report columns for an imported violation', () => {
    expect(buildViolationCellText(imported)).toEqual({
      number: '6625766288',
      incident_date: '2026-03-14',
      time: '0:00',
      city: 'جدة',
      amount: '113',
      description: 'تجاوز السرعة المحددة',
      plate: '5504 أ د',
      brand: 'هوندا',
      employee_name: 'محمود محمد',
      status: 'لم يتم السداد',
      month: '2026-03',
      notes: 'خصم مخالفة شهر مارس',
    });
  });

  it('marks a rental motorcycle next to its brand', () => {
    expect(buildViolationCellText({
      ...imported,
      is_rental_vehicle: true,
      rental_lessor_name: 'شركة النقل السريع',
    }).brand).toBe('هوندا — إيجار: شركة النقل السريع');
  });

  it('falls back to the packed note for a row that predates those columns', () => {
    const cells = buildViolationCellText(legacy);

    expect(cells).toMatchObject({
      number: '',
      city: 'مكة',
      plate: '1234 ب ج',
      brand: '',
      month: '2026-05',
      status: 'تم السداد',
    });
    // With no imported description the free text stands in for it, and is not repeated
    // in the notes column.
    expect(cells.description).toBe('دفعها نقداً');
    expect(cells.notes).toBe('');
  });
});

describe('buildViolationExportRows', () => {
  it('exports one row per violation keyed by the headers shown on screen', () => {
    const rows = buildViolationExportRows([imported, legacy]);

    expect(rows).toHaveLength(2);
    // Guards against the export drifting from the table: same labels, same order.
    expect(Object.keys(rows[0])).toEqual(VIOLATION_COLUMNS.map((c) => c.label));
    expect(rows[0]).toMatchObject({ 'رقم المخالفة': '6625766288', 'المدينة': 'جدة', 'ماركة المركبة': 'هوندا' });
    expect(rows[1]).toMatchObject({ 'رقم اللوحة': '1234 ب ج', 'حالة السداد': 'تم السداد', 'الشهر': '2026-05' });
  });

  it('returns nothing for an empty list rather than a header-only row', () => {
    expect(buildViolationExportRows([])).toEqual([]);
  });
});

describe('VIOLATION_IMPORT_TEMPLATE_HEADERS', () => {
  it('covers the report columns the importer reads and excludes app-derived ones', () => {
    expect(VIOLATION_IMPORT_TEMPLATE_HEADERS).toContain('رقم المخالفة');
    expect(VIOLATION_IMPORT_TEMPLATE_HEADERS).toContain('رقم اللوحة');
    expect(VIOLATION_IMPORT_TEMPLATE_HEADERS).toContain('ماركة المركبة');
    // Filling these in would have no effect — they come from the app, not the report.
    expect(VIOLATION_IMPORT_TEMPLATE_HEADERS).not.toContain('حالة السلفة');
    expect(VIOLATION_IMPORT_TEMPLATE_HEADERS).not.toContain('الحالة');
  });
});
