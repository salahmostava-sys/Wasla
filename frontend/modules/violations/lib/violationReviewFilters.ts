import type { ViolationReviewRow } from '@modules/violations/types/violation.types';

export type ViolationReviewFilterKey =
  | 'number' | 'date' | 'time' | 'city' | 'amount'
  | 'description' | 'plate' | 'brand' | 'employee';

export const REVIEW_FILTER_COLUMNS: ReadonlyArray<{ key: ViolationReviewFilterKey; label: string }> = [
  { key: 'number', label: 'رقم المخالفة' }, { key: 'date', label: 'التاريخ' },
  { key: 'time', label: 'الوقت' }, { key: 'city', label: 'المدينة' },
  { key: 'amount', label: 'المبلغ' }, { key: 'description', label: 'الوصف' },
  { key: 'plate', label: 'رقم اللوحة' }, { key: 'brand', label: 'ماركة المركبة' },
  { key: 'employee', label: 'المتسبب' },
];

export const EMPTY_REVIEW_FILTERS: Record<ViolationReviewFilterKey, string> = {
  number: '', date: '', time: '', city: '', amount: '', description: '',
  plate: '', brand: '', employee: '',
};

function reviewCellText(row: ViolationReviewRow): Record<ViolationReviewFilterKey, string> {
  return {
    number: row.violation_number ?? '', date: row.incident_date, time: row.violation_time ?? '',
    city: row.violation_city ?? '', amount: String(row.amount), description: row.violation_description ?? '',
    plate: row.violation_plate_number ?? '', brand: row.violation_vehicle_brand ?? '',
    employee: row.employees?.name ?? 'غير محدد',
  };
}

export function filterViolationReviews(
  rows: ViolationReviewRow[],
  filters: Record<ViolationReviewFilterKey, string>,
): ViolationReviewRow[] {
  const activeFilters = Object.entries(filters).filter(([, term]) => term.trim());
  if (activeFilters.length === 0) return rows;
  return rows.filter((row) => {
    const cells = reviewCellText(row);
    return activeFilters.every(([key, term]) => (
      cells[key as ViolationReviewFilterKey].toLocaleLowerCase().includes(term.trim().toLocaleLowerCase())
    ));
  });
}
