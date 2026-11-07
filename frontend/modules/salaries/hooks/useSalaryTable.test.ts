import { describe, expect, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import { computeSalaryRow, useSalaryFilteredRows } from './useSalaryTable';
import type { SalaryRow } from '@modules/salaries/types/salary.types';

const buildRow = (overrides: Partial<SalaryRow> = {}): SalaryRow => ({
  id: 'row-1',
  dbId: null,
  dbVersion: null,
  employeeId: 'emp-1',
  employeeName: 'Employee One',
  jobTitle: 'Driver',
  nationalId: '1234567890',
  city: 'Makkah',
  cityKey: 'makkah',
  bankAccount: '123456789',
  hasIban: true,
  paymentMethod: 'bank',
  registeredApps: ['Keeta', 'Talabat'],
  platformOrders: { Keeta: 210, Talabat: 332 },
  platformSalaries: { Keeta: 1200, Talabat: 1710 },
  platformMetrics: {},
  incentives: 50,
  sickAllowance: 40,
  violations: 30,
  customDeductions: { manual: 10 },
  customAdditions: {},
  transfer: 500,
  advanceDeduction: 100,
  advanceInstallmentIds: [],
  advanceRemaining: 0,
  externalDeduction: 20,
  status: 'pending',
  preferredLanguage: 'ar',
  phone: null,
  workDays: 26,
  fuelCost: 0,
  kilometers: 0,
  platformIncome: 0,
  engineBaseSalary: 542,
  ...overrides,
});

describe('computeSalaryRow', () => {
  it('uses summed platform salaries when they are available', () => {
    const result = computeSalaryRow(buildRow());

    expect(result.totalPlatformSalary).toBe(2910);
    expect(result.totalAdditions).toBe(90);
    expect(result.totalDeductions).toBe(160);
    expect(result.netSalary).toBe(2840);
    expect(result.remaining).toBe(2340);
  });

  it('falls back to engineBaseSalary when no platform salary entries exist', () => {
    const result = computeSalaryRow(
      buildRow({
        platformSalaries: {},
        engineBaseSalary: 1800,
      }),
    );

    expect(result.totalPlatformSalary).toBe(1800);
  });

  it('adds typed custom earnings without treating them as deductions', () => {
    const result = computeSalaryRow(buildRow({ customAdditions: { bonus: 125 } }));

    expect(result.totalAdditions).toBe(215);
    expect(result.totalDeductions).toBe(160);
    expect(result.netSalary).toBe(2965);
  });

  it('falls back to engineBaseSalary when platform salary entries are present but all zero', () => {
    const result = computeSalaryRow(
      buildRow({
        platformSalaries: { Keeta: 0, Talabat: 0 },
        engineBaseSalary: 2100,
      }),
    );

    expect(result.totalPlatformSalary).toBe(2100);
  });

  it('keeps the scheme result even when a stale saved base salary is attached', () => {
    const result = computeSalaryRow(
      buildRow({
        platformSalaries: { Keeta: 1128 },
        platformMetrics: {
          Keeta: {
            appName: 'Keeta',
            workType: 'orders',
            calculationMethod: 'tiered',
            ordersCount: 376,
            shiftDays: 0,
            salary: 1128,
          },
        },
        engineBaseSalary: 1095,
      }),
    );

    expect(result.totalPlatformSalary).toBe(1128);
  });

  it('reports 0 when platforms have activity but the schemes produced no salary', () => {
    const result = computeSalaryRow(
      buildRow({
        platformSalaries: { Keeta: 0 },
        platformMetrics: {
          Keeta: {
            appName: 'Keeta',
            workType: 'orders',
            calculationMethod: null,
            ordersCount: 300,
            shiftDays: 0,
            salary: 0,
          },
        },
        engineBaseSalary: 2100,
      }),
    );

    expect(result.totalPlatformSalary).toBe(0);
  });
});

describe('useSalaryFilteredRows computeRow', () => {
  it('returns the same values as computeSalaryRow and recomputes for an edited row object', () => {
    const row = buildRow();
    const { result } = renderHook(() =>
      useSalaryFilteredRows([row], '', 'all', 'all', null, null, ['Keeta', 'Talabat']),
    );
    const { computeRow } = result.current;

    expect(computeRow(row)).toEqual(computeSalaryRow(row));
    expect(computeRow(row)).toBe(computeRow(row));

    const edited = { ...row, transfer: 900 };
    expect(computeRow(edited)).toEqual(computeSalaryRow(edited));
    expect(computeRow(edited).remaining).toBe(1940);
  });
});
