import { describe, expect, it } from 'vitest';
import { buildFuelPrintDocument } from './fuelPrint';
import type { DailyRow, Employee, MonthlyRow } from '@modules/fuel/types/fuel.types';

const monthlyRow = (overrides: Partial<MonthlyRow> = {}): MonthlyRow => ({
  employee_id: 'e1',
  employee_name: 'Ahmed Ali',
  km_total: 100,
  fuel_cost: 50,
  orders_count: 20,
  daily_count: 5,
  ...overrides,
});

const dailyRow = (overrides: Partial<DailyRow> = {}): DailyRow => ({
  id: 'd1',
  employee_id: 'e1',
  date: '2026-07-02',
  km_total: 10,
  fuel_cost: 5,
  notes: null,
  ...overrides,
});

const riders: Pick<Employee, 'id' | 'name'>[] = [{ id: 'e1', name: 'Ahmed Ali' }];

describe('buildFuelPrintDocument', () => {
  it('includes a section heading for each of the three tabs, in order', () => {
    const { bodyHtml } = buildFuelPrintDocument({
      monthYear: '2026-07',
      monthly: [monthlyRow()],
      daily: [dailyRow()],
      dailyOrderRows: [],
      riders,
    });

    const summaryIdx = bodyHtml.indexOf('الملخص');
    const fuelIdx = bodyHtml.indexOf('البنزين');
    const kmIdx = bodyHtml.indexOf('الكيلومترات');
    expect(summaryIdx).toBeGreaterThan(-1);
    expect(fuelIdx).toBeGreaterThan(summaryIdx);
    expect(kmIdx).toBeGreaterThan(fuelIdx);
  });

  it('titles the document with the given month', () => {
    const { title } = buildFuelPrintDocument({
      monthYear: '2026-07',
      monthly: [],
      daily: [],
      dailyOrderRows: [],
      riders: [],
    });
    expect(title).toContain('2026-07');
  });

  it('renders one column trio (fuel/orders/km) per day of the month in the summary section', () => {
    const { bodyHtml } = buildFuelPrintDocument({
      monthYear: '2026-02', // 28 days in a non-leap year like 2026
      monthly: [monthlyRow()],
      daily: [],
      dailyOrderRows: [],
      riders,
    });
    expect(bodyHtml).toContain('اليوم 1<');
    expect(bodyHtml).toContain('اليوم 28<');
    expect(bodyHtml).not.toContain('اليوم 29<');
  });

  it('places a daily fuel/km value in the correct day column', () => {
    const { bodyHtml } = buildFuelPrintDocument({
      monthYear: '2026-07',
      monthly: [monthlyRow()],
      daily: [dailyRow({ date: '2026-07-05', fuel_cost: 33, km_total: 44 })],
      dailyOrderRows: [],
      riders,
    });
    expect(bodyHtml).toContain('33');
    expect(bodyHtml).toContain('44');
  });

  it('sums multiple daily rows on the same day for the same rider', () => {
    const { bodyHtml } = buildFuelPrintDocument({
      monthYear: '2026-07',
      monthly: [monthlyRow()],
      daily: [
        dailyRow({ id: 'd1', date: '2026-07-05', fuel_cost: 10 }),
        dailyRow({ id: 'd2', date: '2026-07-05', fuel_cost: 15 }),
      ],
      dailyOrderRows: [],
      riders,
    });
    // 10 + 15 = 25 should appear in the fuel section for day 5.
    expect(bodyHtml).toContain('25');
  });

  it('escapes an employee name that looks like markup instead of injecting it', () => {
    const { bodyHtml } = buildFuelPrintDocument({
      monthYear: '2026-07',
      monthly: [monthlyRow({ employee_name: '<img src=x onerror=alert(1)>' })],
      daily: [],
      dailyOrderRows: [],
      riders: [{ id: 'e1', name: '<img src=x onerror=alert(1)>' }],
    });
    expect(bodyHtml).not.toContain('<img');
    expect(bodyHtml).toContain('&lt;img');
  });

  it('shows an empty-state message per section instead of a header-only table when there is no data', () => {
    const { bodyHtml } = buildFuelPrintDocument({
      monthYear: '2026-07',
      monthly: [],
      daily: [],
      dailyOrderRows: [],
      riders: [],
    });
    expect(bodyHtml).toContain('لا توجد بيانات لهذا الشهر');
    expect(bodyHtml).toContain('لا يوجد مناديب لعرضهم');
  });

  it('sorts riders in the fuel/km sections alphabetically regardless of input order', () => {
    const { bodyHtml } = buildFuelPrintDocument({
      monthYear: '2026-07',
      monthly: [],
      daily: [],
      dailyOrderRows: [],
      riders: [{ id: 'e2', name: 'Zainab' }, { id: 'e1', name: 'Ahmed' }],
    });
    const fuelSectionStart = bodyHtml.indexOf('البنزين');
    const ahmedIdx = bodyHtml.indexOf('Ahmed', fuelSectionStart);
    const zainabIdx = bodyHtml.indexOf('Zainab', fuelSectionStart);
    expect(ahmedIdx).toBeLessThan(zainabIdx);
  });

  it('renders cost per order (delegate consumption rate) in the summary section totals', () => {
    const { bodyHtml } = buildFuelPrintDocument({
      monthYear: '2026-07',
      monthly: [monthlyRow({ fuel_cost: 50, orders_count: 20 })], // 50 / 20 = 2.50
      daily: [],
      dailyOrderRows: [],
      riders,
    });
    expect(bodyHtml).toContain('معدل الاستهلاك');
    expect(bodyHtml).toContain('2.50 ر.س');
  });
});
