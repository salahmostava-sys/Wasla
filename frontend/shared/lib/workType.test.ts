import { describe, expect, it } from 'vitest';
import {
  getWorkTypeLabel,
  isOrderCapableApp,
  isOrderCapableWorkType,
  isShiftCapableApp,
  isShiftCapableWorkType,
  isHoursTrackedApp,
} from './workType';

describe('workType utility', () => {
  describe('isOrderCapableWorkType', () => {
    it('returns true for orders or hybrid, false for shift', () => {
      expect(isOrderCapableWorkType('orders')).toBe(true);
      expect(isOrderCapableWorkType('hybrid')).toBe(true);
      expect(isOrderCapableWorkType(null)).toBe(true);
      expect(isOrderCapableWorkType('shift')).toBe(false);
    });
  });

  describe('isShiftCapableWorkType', () => {
    it('returns true for shift or hybrid, false for orders', () => {
      expect(isShiftCapableWorkType('shift')).toBe(true);
      expect(isShiftCapableWorkType('hybrid')).toBe(true);
      expect(isShiftCapableWorkType('orders')).toBe(false);
      expect(isShiftCapableWorkType(null)).toBe(false);
    });
  });

  describe('isOrderCapableApp & isShiftCapableApp', () => {
    it('correctly evaluates app carriers', () => {
      const shiftApp = { work_type: 'shift' as const };
      const hybridApp = { work_type: 'hybrid' as const };
      const ordersApp = { work_type: 'orders' as const };

      expect(isOrderCapableApp(shiftApp)).toBe(false);
      expect(isOrderCapableApp(hybridApp)).toBe(true);
      expect(isOrderCapableApp(ordersApp)).toBe(true);

      expect(isShiftCapableApp(shiftApp)).toBe(true);
      expect(isShiftCapableApp(hybridApp)).toBe(true);
      expect(isShiftCapableApp(ordersApp)).toBe(false);
    });
  });

  describe('getWorkTypeLabel', () => {
    it('returns appropriate Arabic labels', () => {
      expect(getWorkTypeLabel('shift')).toBe('دوام');
      expect(getWorkTypeLabel('hybrid')).toBe('مختلط');
      expect(getWorkTypeLabel('orders')).toBe('طلبات');
      expect(getWorkTypeLabel(null)).toBe('طلبات');
    });

    it('labels an hours-tracked shift app as hours-based', () => {
      expect(getWorkTypeLabel('shift', true)).toBe('دوام بالساعات');
      expect(getWorkTypeLabel('hybrid', true)).toBe('مختلط');
    });
  });

  describe('isHoursTrackedApp', () => {
    it('is true only for a shift app with hours tracking on', () => {
      expect(isHoursTrackedApp({ work_type: 'shift', track_hours: true })).toBe(true);
      expect(isHoursTrackedApp({ work_type: 'shift', track_hours: false })).toBe(false);
      expect(isHoursTrackedApp({ work_type: 'shift' })).toBe(false);
      expect(isHoursTrackedApp({ work_type: 'hybrid', track_hours: true })).toBe(false);
      expect(isHoursTrackedApp({ work_type: 'orders', track_hours: true })).toBe(false);
    });
  });
});
