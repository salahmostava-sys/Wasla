import type { ViolationReviewDisplayRow } from '@modules/violations/types/violation.types';
import { tl } from '@app/i18n/literals';

export type ViolationReviewFilterKey =
  | 'number' | 'date' | 'time' | 'city' | 'amount'
  | 'description' | 'plate' | 'brand' | 'lessor' | 'employee';

export const REVIEW_FILTER_COLUMNS: ReadonlyArray<{ key: ViolationReviewFilterKey; label: string }> = [
  { key: 'number', get label() { return tl('رقم المخالفة'); } }, { key: 'date', get label() { return tl('التاريخ'); } },
  { key: 'time', get label() { return tl('الوقت'); } }, { key: 'city', get label() { return tl('المدينة'); } },
  { key: 'amount', get label() { return tl('المبلغ'); } }, { key: 'description', get label() { return tl('الوصف'); } },
  { key: 'plate', get label() { return tl('رقم اللوحة'); } }, { key: 'brand', get label() { return tl('ماركة المركبة'); } },
  { key: 'lessor', get label() { return tl('الشركة المأجرة'); } },
  { key: 'employee', get label() { return tl('المتسبب'); } },
];

export const EMPTY_REVIEW_FILTERS: Record<ViolationReviewFilterKey, string> = {
  number: '', date: '', time: '', city: '', amount: '', description: '',
  plate: '', brand: '', lessor: '', employee: '',
};

/** What a rented vehicle's lessor cell reads when the fleet has no name for it. */
export const RENTAL_LESSOR_MISSING_LABEL = 'إيجار — الشركة غير مسجلة';
export const OWNED_VEHICLE_LABEL = 'مركبة الشركة';

export function reviewLessorText(row: ViolationReviewDisplayRow): string {
  if (!row.is_rental_vehicle) return OWNED_VEHICLE_LABEL;
  return row.rental_lessor_name || RENTAL_LESSOR_MISSING_LABEL;
}

function reviewCellText(row: ViolationReviewDisplayRow): Record<ViolationReviewFilterKey, string> {
  return {
    number: row.violation_number ?? '', date: row.incident_date, time: row.violation_time ?? '',
    city: row.violation_city ?? '', amount: String(row.amount), description: row.violation_description ?? '',
    plate: row.violation_plate_number ?? '', brand: row.violation_vehicle_brand ?? '',
    lessor: reviewLessorText(row),
    employee: row.employees?.name ?? 'غير محدد',
  };
}

export function filterViolationReviews(
  rows: ViolationReviewDisplayRow[],
  filters: Record<ViolationReviewFilterKey, string>,
): ViolationReviewDisplayRow[] {
  const activeFilters = Object.entries(filters).filter(([, term]) => term.trim());
  if (activeFilters.length === 0) return rows;
  return rows.filter((row) => {
    const cells = reviewCellText(row);
    return activeFilters.every(([key, term]) => (
      cells[key as ViolationReviewFilterKey].toLocaleLowerCase().includes(term.trim().toLocaleLowerCase())
    ));
  });
}
