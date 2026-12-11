import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tradeRegisterToBranding } from '@shared/lib/documentBranding';
import { computeSalaryRow } from '@modules/salaries/hooks/useSalaryTable';
import type { SalaryRow } from '@modules/salaries/types/salary.types';
import { useSalaryPrint, type UseSalaryPrintParams } from './useSalaryPrint';

const branding = tradeRegisterToBranding({
  name: 'شركة الاختبار',
  cr_number: '12345678',
  address: 'جدة، السعودية',
});

vi.mock('@shared/hooks/useCompanyBranding', () => ({
  useCompanyBranding: () => ({ branding }),
}));

const sampleRow: SalaryRow = {
  id: 'r1',
  dbId: null,
  dbVersion: null,
  employeeId: 'e1',
  employeeName: 'أحمد محمد',
  jobTitle: 'مندوب توصيل',
  nationalId: '2400000000',
  city: 'جدة',
  cityKey: 'jeddah',
  bankAccount: '',
  hasIban: false,
  paymentMethod: 'cash',
  registeredApps: [],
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
  status: 'approved',
  preferredLanguage: 'ar',
  workDays: 26,
  fuelCost: 0,
  kilometers: 0,
  platformIncome: 0,
  engineBaseSalary: 3000,
};

function buildParams(): UseSalaryPrintParams {
  return {
    filtered: [sampleRow],
    computeRow: computeSalaryRow,
    selectedMonth: '2026-05',
    platforms: [],
    platformColors: {},
    projectName: 'Wasla',
    toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn(), dismiss: vi.fn() } as unknown as UseSalaryPrintParams['toast'],
    setSalaryActionLoading: vi.fn(),
    setBatchQueue: vi.fn(),
    setBatchIndex: vi.fn(),
    setBatchZip: vi.fn(),
    setBatchMonth: vi.fn(),
  };
}

describe('useSalaryPrint handlePrintTable', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.querySelectorAll('iframe').forEach((frame) => frame.remove());
  });

  it('prints company-branded salary table HTML through a hidden iframe instead of a popup window', () => {
    const openSpy = vi.spyOn(globalThis, 'open').mockReturnValue(null);
    const createUrl = vi.spyOn(URL, 'createObjectURL');
    const { result } = renderHook(() => useSalaryPrint(buildParams()));

    result.current.handlePrintTable();

    expect(openSpy).not.toHaveBeenCalled();
    expect(createUrl).not.toHaveBeenCalled();
    const frames = document.querySelectorAll('iframe');
    expect(frames).toHaveLength(1);
    const printedHtml = frames[0].contentDocument?.documentElement.outerHTML ?? '';
    expect(printedHtml).toContain('شركة الاختبار');
    expect(printedHtml).toContain('جدة، السعودية');
    expect(printedHtml).toContain('أحمد محمد');
  });
});
