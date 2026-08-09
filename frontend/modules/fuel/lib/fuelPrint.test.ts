import { describe, expect, it, test } from 'vitest';
import { buildFuelPrintDocument } from './fuelPrint';
import type { DailyRow, Employee, MonthlyRow } from '@modules/fuel/types/fuel.types';

// ─── Factories (Rule 8: real objects, no mocks) ────────────────────────────

const makeMonthly = (overrides: Partial<MonthlyRow> = {}): MonthlyRow => ({
  employee_id: 'e1',
  employee_name: 'أحمد علي',
  km_total: 200,
  fuel_cost: 100,
  orders_count: 40,
  daily_count: 10,
  ...overrides,
});

const makeDaily = (overrides: Partial<DailyRow> = {}): DailyRow => ({
  id: 'd1',
  employee_id: 'e1',
  date: '2026-07-03',
  km_total: 20,
  fuel_cost: 10,
  notes: null,
  ...overrides,
});

const rider = (id: string, name: string): Pick<Employee, 'id' | 'name'> => ({ id, name });

// ─── Unit: document title ──────────────────────────────────────────────────

describe('buildFuelPrintDocument — title', () => {
  it('contains the month-year in the returned title', () => {
    const { title } = buildFuelPrintDocument({
      monthYear: '2026-07',
      monthly: [],
      daily: [],
      dailyOrderRows: [],
      riders: [],
    });
    expect(title).toContain('2026-07');
  });
});

// ─── Unit: day-count per month ────────────────────────────────────────────

describe('buildFuelPrintDocument — days in month', () => {
  // Typed as an explicit 2-tuple: the callback reads two arguments, so a third
  // note column made TypeScript infer a 3-element tuple the callback could not
  // accept. The notes live in comments instead.
  test.each<[string, number]>([
    ['2026-01', 31],
    ['2026-02', 28], // 2026 is not a leap year
    ['2024-02', 29], // leap year
    ['2026-04', 30],
    ['2026-07', 31],
    ['2026-12', 31],
  ])('%s → %d day columns', (monthYear, expectedDays) => {
    const { bodyHtml } = buildFuelPrintDocument({
      monthYear,
      monthly: [makeMonthly()],
      daily: [],
      dailyOrderRows: [],
      riders: [],
    });
    // Last day must be present, next must not
    expect(bodyHtml).toContain(`اليوم ${expectedDays}<`);
    expect(bodyHtml).not.toContain(`اليوم ${expectedDays + 1}<`);
  });
});

// ─── Unit: daily data grouping ────────────────────────────────────────────

describe('buildFuelPrintDocument — daily aggregation', () => {
  it('places fuel value into the correct day column', () => {
    const { bodyHtml } = buildFuelPrintDocument({
      monthYear: '2026-07',
      monthly: [makeMonthly()],
      daily: [makeDaily({ date: '2026-07-15', fuel_cost: 77, km_total: 0 })],
      dailyOrderRows: [],
      riders: [rider('e1', 'أحمد علي')],
    });
    expect(bodyHtml).toContain('77');
  });

  it('sums two daily rows for the same rider on the same day', () => {
    const { bodyHtml } = buildFuelPrintDocument({
      monthYear: '2026-07',
      monthly: [makeMonthly()],
      daily: [
        makeDaily({ id: 'd1', date: '2026-07-10', fuel_cost: 13 }),
        makeDaily({ id: 'd2', date: '2026-07-10', fuel_cost: 17 }),
      ],
      dailyOrderRows: [],
      riders: [rider('e1', 'أحمد علي')],
    });
    // 13 + 17 = 30
    expect(bodyHtml).toContain('30');
  });

  it('keeps two riders on the same day separate (no cross-contamination)', () => {
    const { bodyHtml } = buildFuelPrintDocument({
      monthYear: '2026-07',
      monthly: [
        makeMonthly({ employee_id: 'e1', employee_name: 'أحمد' }),
        makeMonthly({ employee_id: 'e2', employee_name: 'فاطمة', fuel_cost: 999 }),
      ],
      daily: [
        makeDaily({ id: 'd1', employee_id: 'e1', date: '2026-07-01', fuel_cost: 50 }),
        makeDaily({ id: 'd2', employee_id: 'e2', date: '2026-07-01', fuel_cost: 60 }),
      ],
      dailyOrderRows: [],
      riders: [rider('e1', 'أحمد'), rider('e2', 'فاطمة')],
    });
    expect(bodyHtml).toContain('50');
    expect(bodyHtml).toContain('60');
    // The two rider values must appear independently — 50 for Ahmed, 60 for Fatima
    expect(bodyHtml).toContain('>50<');
    expect(bodyHtml).toContain('>60<');
    // Note: 110 legitimately appears in the daily-totals footer (50+60), which is correct behaviour
  });

  it('places orders count from dailyOrderRows into the correct day cell', () => {
    const { bodyHtml } = buildFuelPrintDocument({
      monthYear: '2026-07',
      monthly: [makeMonthly()],
      daily: [],
      dailyOrderRows: [{ employee_id: 'e1', date: '2026-07-20', orders_count: 8 }],
      riders: [],
    });
    expect(bodyHtml).toContain('8');
  });

  it('sums orders from multiple dailyOrderRows for the same rider/day', () => {
    const { bodyHtml } = buildFuelPrintDocument({
      monthYear: '2026-07',
      monthly: [makeMonthly()],
      daily: [],
      dailyOrderRows: [
        { employee_id: 'e1', date: '2026-07-05', orders_count: 3 },
        { employee_id: 'e1', date: '2026-07-05', orders_count: 5 },
      ],
      riders: [],
    });
    expect(bodyHtml).toContain('8');
  });
});

// ─── Unit: empty-state messages ──────────────────────────────────────────

describe('buildFuelPrintDocument — empty state', () => {
  it('shows Arabic empty-state in all three sections when no data is provided', () => {
    const { bodyHtml } = buildFuelPrintDocument({
      monthYear: '2026-07',
      monthly: [],
      daily: [],
      dailyOrderRows: [],
      riders: [],
    });
    expect(bodyHtml).toContain('لا توجد بيانات لهذا الشهر');
    // fuel and km sections share the same riders array — both should be empty
    const fuelIdx = bodyHtml.indexOf('البنزين');
    const kmIdx = bodyHtml.indexOf('الكيلومترات');
    expect(bodyHtml.indexOf('لا يوجد مناديب لعرضهم', fuelIdx)).toBeGreaterThan(fuelIdx);
    expect(bodyHtml.indexOf('لا يوجد مناديب لعرضهم', kmIdx)).toBeGreaterThan(kmIdx);
  });
});

// ─── Unit: XSS / security ────────────────────────────────────────────────

describe('buildFuelPrintDocument — XSS escaping', () => {
  it('escapes HTML in employee_name from monthly rows', () => {
    const { bodyHtml } = buildFuelPrintDocument({
      monthYear: '2026-07',
      monthly: [makeMonthly({ employee_name: '<script>alert("xss")</script>' })],
      daily: [],
      dailyOrderRows: [],
      riders: [],
    });
    expect(bodyHtml).not.toContain('<script>');
    expect(bodyHtml).toContain('&lt;script&gt;');
  });

  it('escapes HTML in rider name from the riders array', () => {
    const { bodyHtml } = buildFuelPrintDocument({
      monthYear: '2026-07',
      monthly: [],
      daily: [],
      dailyOrderRows: [],
      riders: [{ id: 'e1', name: '<img src=x onerror=alert(1)>' }],
    });
    expect(bodyHtml).not.toContain('<img');
    expect(bodyHtml).toContain('&lt;img');
  });

  it('escapes the monthYear value rendered inside the header badge', () => {
    const { bodyHtml } = buildFuelPrintDocument({
      monthYear: '"><svg/onload=alert(1)>',
      monthly: [],
      daily: [],
      dailyOrderRows: [],
      riders: [],
    });
    // The injected payload must not appear raw in the HTML
    expect(bodyHtml).not.toContain('"><svg');
  });
});

// ─── Integration: KPI grid values ────────────────────────────────────────

describe('buildFuelPrintDocument — KPI grid (integration)', () => {
  it('shows correct grand totals in KPI cards when multiple riders exist', () => {
    const { bodyHtml } = buildFuelPrintDocument({
      monthYear: '2026-07',
      monthly: [
        makeMonthly({ employee_id: 'e1', fuel_cost: 100, orders_count: 20, km_total: 300 }),
        makeMonthly({ employee_id: 'e2', employee_name: 'فاطمة', fuel_cost: 200, orders_count: 40, km_total: 600 }),
      ],
      daily: [],
      dailyOrderRows: [],
      riders: [rider('e1', 'أحمد علي'), rider('e2', 'فاطمة')],
    });
    // Total fuel: 300, total orders: 60, total km: 900
    const kpiSection = bodyHtml.slice(0, bodyHtml.indexOf('الملخص'));
    expect(kpiSection).toContain('300');
    expect(kpiSection).toContain('900');
  });

  it('shows average cost-per-order when orders > 0', () => {
    const { bodyHtml } = buildFuelPrintDocument({
      monthYear: '2026-07',
      monthly: [makeMonthly({ fuel_cost: 50, orders_count: 20 })], // 2.50 ر.س/طلب
      daily: [],
      dailyOrderRows: [],
      riders: [],
    });
    expect(bodyHtml).toContain('2.50 ر.س / طلب');
  });

  it('shows em dash instead of cost-per-order when there are no orders', () => {
    const { bodyHtml } = buildFuelPrintDocument({
      monthYear: '2026-07',
      monthly: [makeMonthly({ fuel_cost: 100, orders_count: 0 })],
      daily: [],
      dailyOrderRows: [],
      riders: [],
    });
    // KPI section should show — for avgCostPerOrder
    const kpiSection = bodyHtml.slice(0, bodyHtml.indexOf('الملخص'));
    expect(kpiSection).toContain('—');
  });
});

// ─── Integration: section order ──────────────────────────────────────────

describe('buildFuelPrintDocument — three-section structure (integration)', () => {
  it('renders all three section headings in order: summary → fuel → km', () => {
    const { bodyHtml } = buildFuelPrintDocument({
      monthYear: '2026-07',
      monthly: [makeMonthly()],
      daily: [],
      dailyOrderRows: [],
      riders: [rider('e1', 'أحمد علي')],
    });
    const summaryIdx = bodyHtml.indexOf('الملخص');
    const fuelIdx = bodyHtml.indexOf('البنزين');
    const kmIdx = bodyHtml.indexOf('الكيلومترات');
    expect(summaryIdx).toBeGreaterThan(-1);
    expect(fuelIdx).toBeGreaterThan(summaryIdx);
    expect(kmIdx).toBeGreaterThan(fuelIdx);
  });

  it('renders the grand-total footer row in the summary section', () => {
    const { bodyHtml } = buildFuelPrintDocument({
      monthYear: '2026-07',
      monthly: [makeMonthly({ fuel_cost: 300, orders_count: 60, km_total: 900 })],
      daily: [],
      dailyOrderRows: [],
      riders: [],
    });
    expect(bodyHtml).toContain('الإجمالي الكلي');
  });
});

// ─── Integration: metric sections ────────────────────────────────────────

describe('buildFuelPrintDocument — fuel/km metric sections (integration)', () => {
  it('sorts riders alphabetically in the fuel and km sections regardless of input order', () => {
    const { bodyHtml } = buildFuelPrintDocument({
      monthYear: '2026-07',
      monthly: [],
      daily: [],
      dailyOrderRows: [],
      riders: [rider('e2', 'Zainab'), rider('e1', 'Ahmed')],
    });
    const fuelSectionStart = bodyHtml.indexOf('البنزين');
    const ahmedIdx = bodyHtml.indexOf('Ahmed', fuelSectionStart);
    const zainabIdx = bodyHtml.indexOf('Zainab', fuelSectionStart);
    expect(ahmedIdx).toBeGreaterThan(-1);
    expect(zainabIdx).toBeGreaterThan(-1);
    expect(ahmedIdx).toBeLessThan(zainabIdx);
  });

  it('renders km values (not fuel values) in the km section', () => {
    const { bodyHtml } = buildFuelPrintDocument({
      monthYear: '2026-07',
      monthly: [],
      // km_total = 55, fuel_cost = 99 — only km should appear in the km section
      daily: [makeDaily({ date: '2026-07-01', km_total: 55, fuel_cost: 99 })],
      dailyOrderRows: [],
      riders: [rider('e1', 'أحمد علي')],
    });
    const kmSectionStart = bodyHtml.indexOf('الكيلومترات');
    const kmSectionHtml = bodyHtml.slice(kmSectionStart);
    expect(kmSectionHtml).toContain('55');
    // 99 (fuel-only value) must NOT appear in the km section
    expect(kmSectionHtml).not.toContain('99');
  });

  it('renders fuel values (not km values) in the fuel section', () => {
    const { bodyHtml } = buildFuelPrintDocument({
      monthYear: '2026-07',
      monthly: [],
      daily: [makeDaily({ date: '2026-07-01', km_total: 999, fuel_cost: 42 })],
      dailyOrderRows: [],
      riders: [rider('e1', 'أحمد علي')],
    });
    const fuelSectionStart = bodyHtml.indexOf('البنزين');
    const kmSectionStart = bodyHtml.indexOf('الكيلومترات');
    const fuelSectionHtml = bodyHtml.slice(fuelSectionStart, kmSectionStart);
    expect(fuelSectionHtml).toContain('42');
    // 999 (km-only value) must NOT leak into the fuel section
    expect(fuelSectionHtml).not.toContain('999');
  });
});

// ─── Feature: summary cost-per-order per rider ───────────────────────────

describe('buildFuelPrintDocument — summary section per-rider cost (feature)', () => {
  it('calculates and displays cost-per-order for each rider in the summary rows', () => {
    const { bodyHtml } = buildFuelPrintDocument({
      monthYear: '2026-07',
      monthly: [
        makeMonthly({ employee_id: 'e1', employee_name: 'أحمد', fuel_cost: 50, orders_count: 20 }), // 2.50
        makeMonthly({ employee_id: 'e2', employee_name: 'فاطمة', fuel_cost: 30, orders_count: 10 }), // 3.00
      ],
      daily: [],
      dailyOrderRows: [],
      riders: [],
    });
    const summaryStart = bodyHtml.indexOf('الملخص');
    const fuelStart = bodyHtml.indexOf('البنزين');
    const summarySection = bodyHtml.slice(summaryStart, fuelStart);

    expect(summarySection).toContain('2.50 ر.س');
    expect(summarySection).toContain('3.00 ر.س');
  });

  it('shows placeholder dot (·) instead of zero for riders with no orders', () => {
    const { bodyHtml } = buildFuelPrintDocument({
      monthYear: '2026-07',
      monthly: [makeMonthly({ fuel_cost: 50, orders_count: 0 })],
      daily: [],
      dailyOrderRows: [],
      riders: [],
    });
    // cost-per-order cell should show CELL marker, not "0.00 ر.س"
    expect(bodyHtml).not.toContain('0.00 ر.س');
  });
});

// ─── Feature: daily totals row ────────────────────────────────────────────

describe('buildFuelPrintDocument — daily totals footer in summary (feature)', () => {
  it('shows the sum of all riders fuel for a given day in the footer row', () => {
    const { bodyHtml } = buildFuelPrintDocument({
      monthYear: '2026-07',
      monthly: [
        makeMonthly({ employee_id: 'e1', employee_name: 'أحمد' }),
        makeMonthly({ employee_id: 'e2', employee_name: 'فاطمة' }),
      ],
      daily: [
        makeDaily({ id: 'd1', employee_id: 'e1', date: '2026-07-01', fuel_cost: 30 }),
        makeDaily({ id: 'd2', employee_id: 'e2', date: '2026-07-01', fuel_cost: 20 }),
      ],
      dailyOrderRows: [],
      riders: [],
    });
    // Daily total for day 1 = 30 + 20 = 50
    const summaryStart = bodyHtml.indexOf('الملخص');
    const fuelStart = bodyHtml.indexOf('البنزين');
    const summarySection = bodyHtml.slice(summaryStart, fuelStart);
    expect(summarySection).toContain('50');
  });
});

// ─── Feature: print structure (markup sanity) ────────────────────────────

describe('buildFuelPrintDocument — HTML structure (feature)', () => {
  it('returns bodyHtml with table elements (not just a string)', () => {
    const { bodyHtml } = buildFuelPrintDocument({
      monthYear: '2026-07',
      monthly: [makeMonthly()],
      daily: [],
      dailyOrderRows: [],
      riders: [],
    });
    expect(bodyHtml).toContain('<table');
    expect(bodyHtml).toContain('</table>');
    expect(bodyHtml).toContain('<thead>');
    expect(bodyHtml).toContain('<tbody>');
    expect(bodyHtml).toContain('<tfoot>');
  });

  it('includes a print footer with the platform name', () => {
    const { bodyHtml } = buildFuelPrintDocument({
      monthYear: '2026-07',
      monthly: [],
      daily: [],
      dailyOrderRows: [],
      riders: [],
    });
    expect(bodyHtml).toContain('وصلة');
  });

  it('includes the print-header section with branding', () => {
    const { bodyHtml } = buildFuelPrintDocument({
      monthYear: '2026-07',
      monthly: [],
      daily: [],
      dailyOrderRows: [],
      riders: [],
    });
    expect(bodyHtml).toContain('print-header');
    expect(bodyHtml).toContain('WASLA');
  });
});
