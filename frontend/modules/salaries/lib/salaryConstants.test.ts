import { describe, expect, it } from 'vitest';
import {
  getOrdersCellBackground,
  getSalaryJobTitleDisplay,
  getStatusStyleForPrint,
  shortEmployeeName,
  statusLabels,
  statusStyles,
  toComparableSortValue,
} from './salaryConstants';

describe('salaryConstants utility', () => {
  it('exports statusLabels and statusStyles maps', () => {
    expect(statusLabels.pending).toBe('معلّق');
    expect(statusLabels.approved).toBe('معتمد');
    expect(statusLabels.paid).toBe('مصروف');

    expect(statusStyles.paid).toBe('badge-success');
  });

  describe('getStatusStyleForPrint', () => {
    it('returns green style for paid status', () => {
      expect(getStatusStyleForPrint('paid')).toContain('#0c6a4c');
    });

    it('returns blue style for approved status', () => {
      expect(getStatusStyleForPrint('approved')).toContain('#1f54ad');
    });

    it('returns yellow style for pending status', () => {
      expect(getStatusStyleForPrint('pending')).toContain('#7a4900');
    });
  });

  describe('getOrdersCellBackground', () => {
    it('returns undefined if orders count is zero', () => {
      expect(getOrdersCellBackground(0, true, '#fff')).toBeUndefined();
    });

    it('returns green tint when target is hit', () => {
      expect(getOrdersCellBackground(10, true, '#fff')).toBe('rgba(34,197,94,0.08)');
    });

    it('returns default background when target is not hit', () => {
      expect(getOrdersCellBackground(10, false, '#fff')).toBe('#fff');
    });
  });

  describe('toComparableSortValue', () => {
    it('handles numbers and numeric strings', () => {
      expect(toComparableSortValue(123)).toBe(123);
      expect(toComparableSortValue('456')).toBe('456');
      expect(toComparableSortValue(null)).toBe(0);
    });
  });

  describe('shortEmployeeName', () => {
    it('shows the first three name parts and preserves shorter names', () => {
      expect(shortEmployeeName('صلاح مصطفى عبدالفتاح البسطويسي المرسي')).toBe('صلاح مصطفى عبدالفتاح');
      expect(shortEmployeeName('خالد عمر')).toBe('خالد عمر');
    });
  });

  describe('getSalaryJobTitleDisplay', () => {
    it('compacts the delivery-rider title in Arabic and English without changing other titles', () => {
      expect(getSalaryJobTitleDisplay('مندوب التوصيل', true)).toBe('مندوب');
      expect(getSalaryJobTitleDisplay('Delivery Rider', false)).toBe('Rider');
      expect(getSalaryJobTitleDisplay('مشرف ميدان', true)).toBe('مشرف');
      expect(getSalaryJobTitleDisplay('Field Supervisor', false)).toBe('Supervisor');
      expect(getSalaryJobTitleDisplay('مدير عمليات', true)).toBe('مدير عمليات');
    });
  });
});
