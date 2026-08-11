import { describe, expect, it } from 'vitest';
import { EMPTY_REVIEW_FILTERS, filterViolationReviews } from './violationReviewFilters';
import type { ViolationReviewRow } from '@modules/violations/types/violation.types';

const review = (overrides: Partial<ViolationReviewRow>): ViolationReviewRow => ({
  id: 'review-1', violation_number: '6675010399', incident_date: '2026-08-04',
  violation_time: '17:44', violation_city: 'جدة', amount: 113,
  violation_description: 'تجاوز السرعة', violation_plate_number: '8782 ب ط',
  violation_vehicle_brand: 'هوندا', note: null, assigned_employee_id: 'employee-1',
  assignment_source: 'plate', status: 'pending', employees: { id: 'employee-1', name: 'أحمد علي' },
  ...overrides,
});

describe('filterViolationReviews', () => {
  it('filters every visible report column including the assigned employee', () => {
    const rows = [review({}), review({ id: 'review-2', violation_number: '2002', violation_city: 'مكة', employees: null })];

    expect(filterViolationReviews(rows, { ...EMPTY_REVIEW_FILTERS, number: '6675' })).toHaveLength(1);
    expect(filterViolationReviews(rows, { ...EMPTY_REVIEW_FILTERS, city: 'جدة', employee: 'أحمد' })).toHaveLength(1);
    expect(filterViolationReviews(rows, { ...EMPTY_REVIEW_FILTERS, employee: 'غير محدد' })[0].id).toBe('review-2');
  });
});
