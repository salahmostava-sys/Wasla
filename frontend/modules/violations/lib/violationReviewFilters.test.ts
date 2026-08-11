import { describe, expect, it } from 'vitest';
import {
  EMPTY_REVIEW_FILTERS,
  filterViolationReviews,
  reviewLessorText,
} from './violationReviewFilters';
import type { ViolationReviewDisplayRow } from '@modules/violations/types/violation.types';

const review = (overrides: Partial<ViolationReviewDisplayRow>): ViolationReviewDisplayRow => ({
  id: 'review-1', violation_number: '6675010399', incident_date: '2026-08-04',
  violation_time: '17:44', violation_city: 'جدة', amount: 113,
  violation_description: 'تجاوز السرعة', violation_plate_number: '8782 ب ط',
  violation_vehicle_brand: 'هوندا', note: null, assigned_employee_id: 'employee-1',
  assignment_source: 'plate', status: 'pending', employees: { id: 'employee-1', name: 'أحمد علي' },
  is_rental_vehicle: false, rental_lessor_name: null,
  ...overrides,
});

describe('filterViolationReviews', () => {
  it('filters every visible report column including the assigned employee', () => {
    const rows = [review({}), review({ id: 'review-2', violation_number: '2002', violation_city: 'مكة', employees: null })];

    expect(filterViolationReviews(rows, { ...EMPTY_REVIEW_FILTERS, number: '6675' })).toHaveLength(1);
    expect(filterViolationReviews(rows, { ...EMPTY_REVIEW_FILTERS, city: 'جدة', employee: 'أحمد' })).toHaveLength(1);
    expect(filterViolationReviews(rows, { ...EMPTY_REVIEW_FILTERS, employee: 'غير محدد' })[0].id).toBe('review-2');
  });

  it('filters by the lessor, so every ticket on one rental company can be pulled up at once', () => {
    const rows = [
      review({ is_rental_vehicle: true, rental_lessor_name: 'شركة الرياض للتأجير' }),
      review({ id: 'review-2', is_rental_vehicle: true, rental_lessor_name: 'مؤسسة جدة' }),
      review({ id: 'review-3' }),
    ];

    expect(filterViolationReviews(rows, { ...EMPTY_REVIEW_FILTERS, lessor: 'الرياض' })).toHaveLength(1);
    expect(filterViolationReviews(rows, { ...EMPTY_REVIEW_FILTERS, lessor: 'مركبة الشركة' })[0].id).toBe('review-3');
  });
});

describe('reviewLessorText', () => {
  it('names the lessor for a rented vehicle', () => {
    expect(reviewLessorText(review({ is_rental_vehicle: true, rental_lessor_name: 'مؤسسة جدة' })))
      .toBe('مؤسسة جدة');
  });

  it('says the vehicle is rented even when no lessor was recorded, so the gap is visible', () => {
    expect(reviewLessorText(review({ is_rental_vehicle: true, rental_lessor_name: null })))
      .toBe('إيجار — الشركة غير مسجلة');
  });

  it('marks a company-owned vehicle as such', () => {
    expect(reviewLessorText(review({}))).toBe('مركبة الشركة');
  });
});
