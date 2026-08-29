/**
 * UNIT — the single base-salary rule.
 *
 * Pure functions only: no React, no services, no I/O.
 *
 * The salaries page must derive the base salary from exactly one place — the
 * salary engine's per-platform result, which is the schemes registered in the
 * system applied to the month's activity. Three functions read that rule and
 * they must agree bit for bit, or the table, the activity card and the payslip
 * start showing different numbers for the same rider:
 *
 *   getDisplayedBaseSalary  — the rule itself
 *   computeSalaryRow        — what the table column and the totals footer show
 *   netSalaryFromSnapshot   — what an approved snapshot is worth
 */
import { describe, expect, it } from 'vitest';
import { getDisplayedBaseSalary } from './salaryUtils';
import {
  buildSalaryApprovalRecord,
  calculateCanonicalPayrollTotals,
  netSalaryFromSnapshot,
} from './salaryDomain';
import { computeSalaryRow } from '@modules/salaries/hooks/useSalaryTable';
import type {
  PlatformSalaryMetric,
  SalaryRow,
  SalaryRowSnapshot,
} from '@modules/salaries/types/salary.types';

const metric = (over: Partial<PlatformSalaryMetric> = {}): PlatformSalaryMetric => ({
  appName: 'Keeta',
  workType: 'orders',
  calculationMethod: 'tiered',
  ordersCount: 0,
  shiftDays: 0,
  salary: 0,
  ...over,
});

const buildRow = (over: Partial<SalaryRow> = {}): SalaryRow => ({
  id: 'row-1',
  dbId: null,
  dbVersion: null,
  employeeId: 'emp-1',
  employeeName: 'أحسن علي محمد أمير',
  jobTitle: 'مندوب توصيل',
  nationalId: '2599208333',
  city: 'مكة',
  cityKey: 'makkah',
  bankAccount: '',
  hasIban: false,
  paymentMethod: 'cash',
  registeredApps: ['Keeta'],
  platformOrders: {},
  platformSalaries: {},
  platformMetrics: {},
  incentives: 0,
  sickAllowance: 0,
  violations: 0,
  customDeductions: {},
  transfer: 0,
  advanceDeduction: 0,
  advanceInstallmentIds: [],
  advanceRemaining: 0,
  externalDeduction: 0,
  status: 'pending',
  preferredLanguage: 'ar',
  phone: null,
  workDays: 0,
  fuelCost: 0,
  kilometers: 0,
  platformIncome: 0,
  ...over,
});

describe('UNIT: base salary comes from the schemes, never from a saved number', () => {
  /**
   * The reported defect, reduced to its smallest form. A saved salary record
   * carried base_salary = 1095 while the schemes now produce 1128 for the same
   * 376 orders. The table read the saved number and the activity card read the
   * scheme result, so one rider showed two salaries on one screen.
   */
  const staleSavedRow = buildRow({
    platformOrders: { Keeta: 376 },
    platformSalaries: { Keeta: 1128 },
    platformMetrics: { Keeta: metric({ ordersCount: 376, salary: 1128 }) },
    engineBaseSalary: 1095,
  });

  it('prefers the scheme result over a stale saved base salary', () => {
    expect(getDisplayedBaseSalary(staleSavedRow)).toBe(1128);
  });

  it('agrees across every function that exposes a base salary', () => {
    const snapshot: Partial<SalaryRowSnapshot> = {
      platformSalaries: staleSavedRow.platformSalaries,
      platformMetrics: staleSavedRow.platformMetrics,
      engineBaseSalary: staleSavedRow.engineBaseSalary,
    };

    expect(computeSalaryRow(staleSavedRow).totalPlatformSalary).toBe(1128);
    // No additions and no deductions on this row, so the snapshot's net is the
    // base salary alone — which is what makes the comparison meaningful.
    expect(netSalaryFromSnapshot(snapshot)).toBe(1128);
  });

  it('sums every platform rather than reporting the largest one', () => {
    const row = buildRow({
      platformSalaries: { Keeta: 1128, Talabat: 872 },
      platformMetrics: {
        Keeta: metric({ ordersCount: 376, salary: 1128 }),
        Talabat: metric({ appName: 'Talabat', ordersCount: 200, salary: 872 }),
      },
      engineBaseSalary: 1095,
    });

    expect(getDisplayedBaseSalary(row)).toBe(2000);
  });

  it('keeps fractional halalas instead of rounding per platform', () => {
    const row = buildRow({
      platformSalaries: { Keeta: 1128.33, Talabat: 871.34 },
      platformMetrics: {
        Keeta: metric({ ordersCount: 376, salary: 1128.33 }),
        Talabat: metric({ appName: 'Talabat', ordersCount: 200, salary: 871.34 }),
      },
    });

    expect(getDisplayedBaseSalary(row)).toBeCloseTo(1999.67, 2);
  });
});

describe('UNIT: the two leaf cases where no scheme output exists', () => {
  it('reports 0 when platforms have activity but the schemes produced nothing', () => {
    // An unconfigured scheme must stay visible as a zero, not be papered over
    // with whatever number happened to be saved last month.
    const row = buildRow({
      platformOrders: { Keeta: 300 },
      platformSalaries: { Keeta: 0 },
      platformMetrics: { Keeta: metric({ ordersCount: 300, calculationMethod: null }) },
      engineBaseSalary: 2100,
    });

    expect(getDisplayedBaseSalary(row)).toBe(0);
    expect(computeSalaryRow(row).totalPlatformSalary).toBe(0);
  });

  it('uses the manual base salary when there is no platform activity at all', () => {
    // Administrative staff: no scheme applies, so the manually entered figure
    // is the only input that exists.
    const row = buildRow({ engineBaseSalary: 4500 });

    expect(getDisplayedBaseSalary(row)).toBe(4500);
    expect(computeSalaryRow(row).totalPlatformSalary).toBe(4500);
  });

  it('treats a rider whose platforms are all idle as having no activity', () => {
    const row = buildRow({
      platformSalaries: { Keeta: 0 },
      platformMetrics: { Keeta: metric() },
      engineBaseSalary: 1800,
    });

    expect(getDisplayedBaseSalary(row)).toBe(1800);
  });

  it('counts shift days as activity, not just orders', () => {
    const row = buildRow({
      platformSalaries: { Jahez: 0 },
      platformMetrics: {
        Jahez: metric({
          appName: 'Jahez',
          workType: 'shift',
          shiftDays: 12,
          calculationMethod: null,
        }),
      },
      engineBaseSalary: 3000,
    });

    expect(getDisplayedBaseSalary(row)).toBe(0);
  });

  it('returns 0 rather than NaN when the row carries nothing at all', () => {
    expect(getDisplayedBaseSalary(buildRow())).toBe(0);
  });
});

describe('UNIT: netSalaryFromSnapshot', () => {
  const snapshot = (over: Partial<SalaryRowSnapshot> = {}): Partial<SalaryRowSnapshot> => ({
    platformSalaries: { Keeta: 1128 },
    platformMetrics: { Keeta: metric({ ordersCount: 376, salary: 1128 }) },
    ...over,
  });

  it('returns null when the snapshot has no platform salaries to read', () => {
    expect(netSalaryFromSnapshot({ incentives: 500 })).toBeNull();
  });

  it('adds allowances and subtracts every deduction channel', () => {
    const net = netSalaryFromSnapshot(
      snapshot({
        incentives: 200,
        sickAllowance: 100,
        violations: 30,
        advanceDeduction: 50,
        externalDeduction: 10,
        customDeductions: { 'manual___خصم يدوي': 25 },
      }),
    );

    // 1128 + 300 − 115
    expect(net).toBe(1313);
  });

  it('ignores a stale engineBaseSalary stored alongside the snapshot', () => {
    expect(netSalaryFromSnapshot(snapshot({ engineBaseSalary: 1095 }))).toBe(1128);
  });

  it('falls back to the manual base salary for a snapshot with no activity', () => {
    expect(
      netSalaryFromSnapshot({
        platformSalaries: {},
        platformMetrics: {},
        engineBaseSalary: 4500,
        incentives: 500,
      }),
    ).toBe(5000);
  });
});

describe('UNIT: canonical payroll totals', () => {
  it('uses the established zero floor consistently for table, approval, and snapshot values', () => {
    const row = buildRow({
      platformSalaries: { Keeta: 100 },
      platformMetrics: { Keeta: metric({ ordersCount: 10, salary: 100 }) },
      incentives: 50,
      customAdditions: { 'Keeta___bonus': 25 },
      advanceDeduction: 100,
      externalDeduction: 50,
      violations: 80,
      customDeductions: { 'Keeta___penalty': 20 },
    });
    const totals = calculateCanonicalPayrollTotals(row);
    const approval = buildSalaryApprovalRecord({
      row,
      monthYear: '2026-08',
      expectedVersion: null,
    });

    expect(totals).toEqual({
      grossSalary: 100,
      totalAdditions: 75,
      totalDeductions: 250,
      netSalary: 0,
    });
    expect(computeSalaryRow(row).netSalary).toBe(0);
    expect(approval.net_salary).toBe(0);
    expect(netSalaryFromSnapshot(approval.sheet_snapshot as Partial<SalaryRowSnapshot>)).toBe(0);
  });

  it('includes dynamic additions and deductions without using presentation tone', () => {
    const row = buildRow({
      platformSalaries: { Keeta: 1000 },
      platformMetrics: { Keeta: metric({ ordersCount: 10, salary: 1000 }) },
      customAdditions: { 'Keeta___earning': 125 },
      customDeductions: { 'Keeta___deduction': 75 },
    });
    const totals = calculateCanonicalPayrollTotals(row);
    const approval = buildSalaryApprovalRecord({ row, monthYear: '2026-08', expectedVersion: null });

    expect(totals.netSalary).toBe(1050);
    expect(computeSalaryRow(row).netSalary).toBe(1050);
    expect(approval.net_salary).toBe(1050);
    expect(netSalaryFromSnapshot(approval.sheet_snapshot as Partial<SalaryRowSnapshot>)).toBe(1050);
  });
});
