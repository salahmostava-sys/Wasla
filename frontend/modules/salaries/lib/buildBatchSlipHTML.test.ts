import { describe, expect, it } from 'vitest';
import type { SalaryRow } from '@modules/salaries/types/salary.types';
import { buildBatchSlipHTML } from './buildBatchSlipHTML';

const row: SalaryRow = {
  id: 'employee-1', dbId: null, dbVersion: null, employeeId: 'employee-1',
  employeeName: 'أحمد محمد', jobTitle: 'مندوب', nationalId: '1234567890',
  city: 'جدة', cityKey: 'jeddah', bankAccount: '', hasIban: false,
  paymentMethod: 'cash', registeredApps: [], platformOrders: {}, platformSalaries: {},
  platformMetrics: {}, incentives: 0, sickAllowance: 0, violations: 0,
  customDeductions: {}, transfer: 0, advanceDeduction: 0, advanceInstallmentIds: [],
  advanceRemaining: 0, externalDeduction: 0, status: 'approved', preferredLanguage: 'ar',
  workDays: 26, fuelCost: 0, kilometers: 0, platformIncome: 0, engineBaseSalary: 3000,
};

describe('buildBatchSlipHTML', () => {
  it('includes the configured default header and footer in rider salary slips', () => {
    const html = buildBatchSlipHTML(row, 'أغسطس 2026', 'وصلة', undefined, {
      header_html: '<strong>ترويسة الرواتب المعتمدة</strong>',
      footer_html: 'نهاية الكشف',
      selected_columns: [],
    });

    expect(html).toContain('ترويسة الرواتب المعتمدة');
    expect(html).toContain('نهاية الكشف');
  });

  it('renders the canonical non-negative net in the batch slip output', () => {
    const html = buildBatchSlipHTML({
      ...row,
      platformSalaries: { Keeta: 100 },
      platformMetrics: { Keeta: {
        appName: 'Keeta',
        workType: 'orders',
        calculationMethod: 'orders',
        ordersCount: 1,
        shiftDays: 0,
        salary: 100,
      } },
      advanceDeduction: 200,
      violations: 150,
    }, 'أغسطس 2026', 'وصلة');

    expect(html).toContain('>0 ر.س');
    expect(html).not.toContain('>-250 ر.س');
  });
});
