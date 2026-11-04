import { describe, expect, it } from 'vitest';
import {
  assignmentEndMs,
  assignmentStartMs,
  convertToAdvanceButtonLabel,
  convertToAdvanceTitle,
  deleteViolationButtonLabel,
  formatViolationFormDateDisplay,
  getViolationSortValue,
  savedViolationsCountLabel,
  violationApprovalBadgeClasses,
  violationApprovalStatusLabel,
} from './violationUtils';
import type { VehicleAssignmentForViolation } from '@modules/violations/types/violation.types';

describe('violationUtils utility', () => {
  describe('assignmentStartMs & assignmentEndMs', () => {
    it('calculates start and end timestamps from vehicle assignments', () => {
      const assignment: VehicleAssignmentForViolation = {
        id: 'assignment-1',
        employee_id: 'employee-1',
        start_at: '2026-07-01T08:00:00Z',
        start_date: '2026-07-01',
        returned_at: '2026-07-10T18:00:00Z',
        end_date: '2026-07-10',
      };

      const start = assignmentStartMs(assignment);
      const end = assignmentEndMs(assignment);
      expect(start).toBeGreaterThan(0);
      expect(end).toBeGreaterThan(start);
    });
  });

  describe('formatViolationFormDateDisplay', () => {
    it('formats date and time when use_time is enabled', () => {
      const form = {
        use_time: true,
        violation_datetime: '2026-07-28T14:30:00Z',
        violation_date_only: '2026-07-28',
      };

      const display = formatViolationFormDateDisplay(form as never);
      expect(display).toContain('28/07/2026');
    });
  });

  describe('labels and badge classes', () => {
    it('returns approval status labels in Arabic', () => {
      expect(violationApprovalStatusLabel('pending')).toBe('قيد المراجعة');
      expect(violationApprovalStatusLabel('approved')).toBe('موافَق');
      expect(violationApprovalStatusLabel('rejected')).toBe('مرفوض');
    });

    it('returns advance conversion button labels', () => {
      expect(convertToAdvanceButtonLabel(null, 'v1', false)).toBe('تحويل لسلفة');
      expect(convertToAdvanceButtonLabel(null, 'v1', true)).toBe('تم التحويل لسلفة');
      expect(convertToAdvanceTitle(true)).toBe('تم تحويل هذه المخالفة لسلفة');
    });

    it('returns delete button state label', () => {
      expect(deleteViolationButtonLabel('v1', 'v1')).toBe('…');
      expect(deleteViolationButtonLabel(null, 'v1')).toBe('حذف');
    });

    it('returns saved violations count string', () => {
      expect(savedViolationsCountLabel(true, 5)).toBe('جارٍ التحميل…');
      expect(savedViolationsCountLabel(false, 5)).toBe('5 سجل');
    });

    it('returns badge CSS classes', () => {
      expect(violationApprovalBadgeClasses('approved')).toContain('text-success');
      expect(violationApprovalBadgeClasses('rejected')).toContain('text-destructive');
    });
  });

  describe('getViolationSortValue', () => {
    const mockRecord = {
      amount: 500,
      incident_date: '2026-07-15',
      status: 'approved',
      violation_details: 'سرعة زائدة',
      employee_name: 'علي حسن',
    } as never;

    it('returns expected field value for sorting', () => {
      expect(getViolationSortValue(mockRecord, 'amount', () => false)).toBe(500);
      expect(getViolationSortValue(mockRecord, 'incident_date', () => false)).toBe('2026-07-15');
      expect(getViolationSortValue(mockRecord, 'advance_status', () => true)).toBe(1);
    });

    it('sorts the month column by the deduction month, not by employee name', () => {
      expect(getViolationSortValue({ ...(mockRecord as object), apply_month: '2026-12' } as never, 'apply_month', () => false)).toBe('2026-12');
    });
  });
});
