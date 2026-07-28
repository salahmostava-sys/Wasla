import { describe, expect, it } from 'vitest';
import {
  calcDailyStats,
  calcMonthlyStats,
  filterDailyRows,
  filterMonthlyRows,
  fuelPerOrderBadgeClass,
} from './fuelCalculations';

describe('fuelCalculations utility', () => {
  describe('fuelPerOrderBadgeClass', () => {
    it('returns badge class and label according to value ranges', () => {
      expect(fuelPerOrderBadgeClass(null)).toBeNull();
      expect(fuelPerOrderBadgeClass(0.3)).toEqual({ label: 'ممتاز', className: 'badge-success' });
      expect(fuelPerOrderBadgeClass(0.8)).toEqual({ label: 'متوسط', className: 'badge-warning' });
      expect(fuelPerOrderBadgeClass(1.5)).toEqual({ label: 'مرتفع', className: 'badge-urgent' });
    });
  });

  describe('filterMonthlyRows & filterDailyRows', () => {
    it('filters rows by search string', () => {
      const monthly = [
        { employee_name: 'أحمد علي', km_total: 100, fuel_cost: 50, orders_count: 20 },
        { employee_name: 'سالم حسن', km_total: 200, fuel_cost: 100, orders_count: 40 },
      ];

      expect(filterMonthlyRows(monthly, 'أحمد')).toHaveLength(1);
      expect(filterMonthlyRows(monthly, '')).toHaveLength(2);

      const daily = [
        { km_total: 10, fuel_cost: 5, employee: { name: 'علي' } },
        { km_total: 20, fuel_cost: 10, employee: { name: 'عمر' } },
      ];

      expect(filterDailyRows(daily, 'عمر')).toHaveLength(1);
    });
  });

  describe('calcMonthlyStats & calcDailyStats', () => {
    it('calculates aggregates correctly', () => {
      const rows = [
        { employee_name: 'e1', km_total: 100, fuel_cost: 50, orders_count: 10 },
        { employee_name: 'e2', km_total: 100, fuel_cost: 50, orders_count: 10 },
      ];

      const stats = calcMonthlyStats(rows);
      expect(stats.totalKm).toBe(200);
      expect(stats.totalFuel).toBe(100);
      expect(stats.totalOrders).toBe(20);
      expect(stats.avgCostPerKm).toBe(0.5);

      const dailyStats = calcDailyStats([{ km_total: 50, fuel_cost: 25 }]);
      expect(dailyStats.dailyTotalKm).toBe(50);
      expect(dailyStats.dailyTotalFuel).toBe(25);
    });
  });
});
