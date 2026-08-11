import type { ViolationRecord, ViolationSortFieldKey } from '@modules/violations/types/violation.types';
import { parseViolationNote } from '@modules/violations/lib/violationNote';
import { violationApprovalStatusLabel } from '@modules/violations/lib/violationUtils';

/**
 * One definition of the violations table's columns, shared by the on-screen table, the
 * Excel export and the print view — so what you export is always exactly what you see.
 */

export type ViolationColumnKey =
  | 'number' | 'incident_date' | 'time' | 'city' | 'amount' | 'description'
  | 'plate' | 'brand' | 'employee_name' | 'status' | 'advance' | 'notes';

export type ViolationColumnDef = {
  key: ViolationColumnKey;
  label: string;
  /** Only set where the page hook already knows how to sort by that field. */
  sortField?: ViolationSortFieldKey;
  className?: string;
};

/** Ordered to match the official violations report. */
export const VIOLATION_COLUMNS: ViolationColumnDef[] = [
  { key: 'number', label: 'رقم المخالفة', className: 'min-w-[130px]' },
  { key: 'incident_date', label: 'التاريخ', sortField: 'incident_date', className: 'min-w-[105px]' },
  { key: 'time', label: 'الوقت', className: 'min-w-[70px]' },
  { key: 'city', label: 'المدينة', className: 'min-w-[85px]' },
  { key: 'amount', label: 'المبلغ', sortField: 'amount', className: 'min-w-[95px]' },
  { key: 'description', label: 'الوصف', sortField: 'violation_details', className: 'min-w-[240px]' },
  { key: 'plate', label: 'رقم اللوحة', className: 'min-w-[110px]' },
  { key: 'brand', label: 'ماركة المركبة', className: 'min-w-[110px]' },
  { key: 'employee_name', label: 'اسم المندوب', sortField: 'employee_name', className: 'min-w-[140px]' },
  { key: 'status', label: 'الحالة', sortField: 'status', className: 'min-w-[105px]' },
  { key: 'advance', label: 'حالة السلفة', sortField: 'advance_status', className: 'min-w-[125px]' },
  { key: 'notes', label: 'ملاحظات', className: 'min-w-[130px]' },
];

export const EMPTY_VIOLATION_COLUMN_FILTERS: Record<ViolationColumnKey, string> = {
  number: '', incident_date: '', time: '', city: '', amount: '', description: '',
  plate: '', brand: '', employee_name: '', status: '', advance: '', notes: '',
};

/**
 * The text each cell shows, so a column filter matches exactly what the user reads —
 * typing "موافَق" filters the status column even though the stored value is "approved".
 *
 * Imported rows carry the report fields as real columns; rows created through the manual
 * form (and everything predating those columns) only have them packed into the note, so
 * the plate/city/notes fall back to parsing it.
 */
export function buildViolationCellText(
  v: ViolationRecord,
  convertedAdv: boolean,
): Record<ViolationColumnKey, string> {
  const parsed = parseViolationNote(v.violation_details);
  const description = v.violation_description ?? '';
  return {
    number: v.violation_number ?? '',
    incident_date: v.incident_date ?? '',
    time: v.violation_time ?? '',
    city: v.violation_city ?? parsed.city ?? '',
    amount: v.amount?.toLocaleString('en-US') ?? '',
    // Without an imported description the old free-text note is the closest thing to one.
    description: description || parsed.remainder,
    plate: v.violation_plate_number ?? parsed.plateNumber ?? '',
    brand: v.is_rental_vehicle
      ? [v.violation_vehicle_brand, v.rental_lessor_name ? `إيجار: ${v.rental_lessor_name}` : 'إيجار'].filter(Boolean).join(' — ')
      : (v.violation_vehicle_brand ?? ''),
    employee_name: v.employee_name ?? '',
    status: violationApprovalStatusLabel(v.status),
    advance: convertedAdv ? 'محوّلة إلى سلفة' : 'غير محوّلة',
    // Avoid printing the same text twice when it already filled the description column.
    notes: description ? parsed.remainder : '',
  };
}

/** Rows for `XLSX.utils.json_to_sheet`, keyed by the same Arabic headers shown on screen. */
export function buildViolationExportRows(
  violations: ViolationRecord[],
  isConverted: (v: ViolationRecord) => boolean,
): Record<string, string>[] {
  return violations.map((v) => {
    const cells = buildViolationCellText(v, isConverted(v));
    return Object.fromEntries(VIOLATION_COLUMNS.map((col) => [col.label, cells[col.key]]));
  });
}

/**
 * Headers for the blank import template. Deliberately the columns of the official report
 * only — the sheet is for feeding violations in, so derived columns (حالة السلفة) and the
 * app's own approval state have no place in it.
 */
export const VIOLATION_IMPORT_TEMPLATE_HEADERS = [
  'رقم المخالفة', 'التاريخ', 'الوقت', 'المدينة', 'المبلغ', 'الوصف',
  'رقم اللوحة', 'ماركة المركبة', 'اسم المندوب', 'ملاحظات',
];
