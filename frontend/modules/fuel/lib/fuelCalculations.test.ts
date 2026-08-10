import { describe, expect, it } from 'vitest';
import {
  calcMonthlyStats,
  filterDailyRows,
  filterMonthlyRows,
  formatFuelNumber,
} from './fuelCalculations';

// ─── Unit: formatFuelNumber ───────────────────────────────────────────────

describe('formatFuelNumber — grid cell display', () => {
  it('drops the floating-point noise that summing numeric columns produces', () => {
    expect(formatFuelNumber(0.1 + 0.2)).toBe('0.3');
    expect(formatFuelNumber(1.005 + 2.005)).toBe('3.01');
  });

  it('keeps up to two decimals and never pads with trailing zeros', () => {
    expect(formatFuelNumber(12)).toBe('12');
    expect(formatFuelNumber(12.5)).toBe('12.5');
    expect(formatFuelNumber(12.567)).toBe('12.57');
  });

  it('groups thousands so wide totals stay readable', () => {
    expect(formatFuelNumber(1234567.891)).toBe('1,234,567.89');
  });
});

// ─── Unit: filterMonthlyRows ──────────────────────────────────────────────

describe('filterMonthlyRows — search filtering', () => {
  const rows = [
    { employee_name: 'أحمد علي', km_total: 100, fuel_cost: 50, orders_count: 20 },
    { employee_name: 'سالم حسن', km_total: 200, fuel_cost: 100, orders_count: 40 },
    { employee_name: 'فاطمة محمد', km_total: 150, fuel_cost: 75, orders_count: 30 },
  ];

  it('returns all rows when search is empty', () => {
    expect(filterMonthlyRows(rows, '')).toHaveLength(3);
  });

  it('filters case-insensitively on employee_name', () => {
    expect(filterMonthlyRows(rows, 'أحمد')).toHaveLength(1);
    expect(filterMonthlyRows(rows, 'AHMED')).toHaveLength(0); // Arabic — no Latin match
  });

  it('returns empty array when no employee matches the search', () => {
    expect(filterMonthlyRows(rows, 'غير موجود')).toHaveLength(0);
  });

  it('preserves all matching rows when multiple employees share a partial name', () => {
    const duplicateRows = [
      ...rows,
      { employee_name: 'أحمد سعيد', km_total: 80, fuel_cost: 40, orders_count: 10 },
    ];
    expect(filterMonthlyRows(duplicateRows, 'أحمد')).toHaveLength(2);
  });

  it('is generic — preserves extra fields on matching rows', () => {
    const extended = [{ employee_name: 'أحمد', km_total: 10, fuel_cost: 5, orders_count: 1, custom: 'x' }];
    const result = filterMonthlyRows(extended, 'أحمد');
    expect(result[0]).toHaveProperty('custom', 'x');
  });
});

// ─── Unit: filterDailyRows ────────────────────────────────────────────────

describe('filterDailyRows — search filtering', () => {
  const rows = [
    { km_total: 10, fuel_cost: 5, employee: { name: 'علي' } },
    { km_total: 20, fuel_cost: 10, employee: { name: 'عمر' } },
    { km_total: 30, fuel_cost: 15 }, // row with no employee
  ];

  it('returns all rows when search is empty', () => {
    expect(filterDailyRows(rows, '')).toHaveLength(3);
  });

  it('matches by employee name substring', () => {
    expect(filterDailyRows(rows, 'علي')).toHaveLength(1);
    expect(filterDailyRows(rows, 'عمر')).toHaveLength(1);
  });

  it('treats rows without an employee as non-matching when search is non-empty', () => {
    // Row 3 has no employee; it should not match any search
    expect(filterDailyRows(rows, 'علي')).not.toContain(rows[2]);
  });

  it('returns empty array when no row matches', () => {
    expect(filterDailyRows(rows, 'خالد')).toHaveLength(0);
  });
});

// ─── Unit: calcMonthlyStats ───────────────────────────────────────────────

describe('calcMonthlyStats — monthly aggregation', () => {
  it('sums km, fuel and orders across all rows', () => {
    const rows = [
      { employee_name: 'e1', km_total: 100, fuel_cost: 50, orders_count: 10 },
      { employee_name: 'e2', km_total: 200, fuel_cost: 100, orders_count: 30 },
    ];
    const { totalKm, totalFuel, totalOrders } = calcMonthlyStats(rows);
    expect(totalKm).toBe(300);
    expect(totalFuel).toBe(150);
    expect(totalOrders).toBe(40);
  });

  it('calculates avgCostPerKm as fuel / km', () => {
    const rows = [{ employee_name: 'e1', km_total: 200, fuel_cost: 100, orders_count: 10 }];
    expect(calcMonthlyStats(rows).avgCostPerKm).toBe(0.5);
  });

  it('returns 0 for avgCostPerKm when totalKm is 0 (guards divide-by-zero)', () => {
    const rows = [{ employee_name: 'e1', km_total: 0, fuel_cost: 100, orders_count: 10 }];
    expect(calcMonthlyStats(rows).avgCostPerKm).toBe(0);
  });

  it('returns all zeros for an empty input array', () => {
    const stats = calcMonthlyStats([]);
    expect(stats.totalKm).toBe(0);
    expect(stats.totalFuel).toBe(0);
    expect(stats.totalOrders).toBe(0);
    expect(stats.avgCostPerKm).toBe(0);
  });
});

// ─── Integration: filter → calc pipeline ─────────────────────────────────

describe('filterMonthlyRows → calcMonthlyStats pipeline (integration)', () => {
  it('calculates stats only for the filtered subset of employees', () => {
    const rows = [
      { employee_name: 'أحمد', km_total: 100, fuel_cost: 50, orders_count: 10 },
      { employee_name: 'سالم', km_total: 200, fuel_cost: 100, orders_count: 20 },
    ];
    const filtered = filterMonthlyRows(rows, 'أحمد');
    const stats = calcMonthlyStats(filtered);
    // Only Ahmed's data
    expect(stats.totalKm).toBe(100);
    expect(stats.totalFuel).toBe(50);
    expect(stats.totalOrders).toBe(10);
  });

  it('returns zero stats when filter matches nothing', () => {
    const rows = [
      { employee_name: 'أحمد', km_total: 100, fuel_cost: 50, orders_count: 10 },
    ];
    const filtered = filterMonthlyRows(rows, 'غير موجود');
    const stats = calcMonthlyStats(filtered);
    expect(stats.totalKm).toBe(0);
    expect(stats.totalFuel).toBe(0);
    expect(stats.totalOrders).toBe(0);
  });
});
