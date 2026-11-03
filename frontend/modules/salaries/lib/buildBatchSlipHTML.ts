import { getSlipTranslations } from '@shared/lib/salarySlipTranslations';
import { buildSalarySlipHTML } from '@modules/salaries/lib/buildSalarySlipHTML';
import { buildSlipFieldsFromRow, buildSlipEmployeeInfo } from '@modules/salaries/lib/buildSalarySlipFields';
import { calculateCanonicalPayrollTotals, remainingAfterTransfer } from '@modules/salaries/lib/salaryDomain';
import type { SalaryRow } from '@modules/salaries/types/salary.types';
import type { CompanyBranding } from '@shared/lib/documentBranding';
import type { SalarySlipTemplate } from '@services/salarySlipTemplateService';

export function buildBatchSlipHTML(
  row: SalaryRow,
  batchMonth: string,
  projectName: string,
  branding?: CompanyBranding,
  template?: Pick<SalarySlipTemplate, 'header_html' | 'footer_html' | 'selected_columns'>,
): string {
  const t = getSlipTranslations(row.preferredLanguage);

  const platformRows = row.registeredApps
    .filter((app) => (row.platformOrders[app] || 0) > 0)
    .map((app) => ({
      name: app,
      orders: row.platformOrders[app] || 0,
      salary: row.platformSalaries[app] || 0,
    }));

  // Use the canonical totals so batch PDF/Telegram slips match the table.
  const payrollTotals = calculateCanonicalPayrollTotals(row);
  const totalPlatformSalary = payrollTotals.grossSalary;
  const totalAdditions = payrollTotals.totalAdditions;
  const totalEarnings = totalPlatformSalary + totalAdditions;
  const totalDeductions = payrollTotals.totalDeductions;
  const netSalary = payrollTotals.netSalary;
  const remaining = remainingAfterTransfer(netSalary, row.transfer);

  const computed = {
    totalPlatformSalary,
    totalAdditions,
    totalWithSalary: totalEarnings,
    totalDeductions,
    netSalary,
    remaining,
  };

  const fields = buildSlipFieldsFromRow(row, computed, t);
  const monthField = fields.find((field) => field.key === 'month');
  if (monthField) {
    monthField.value = batchMonth;
  }

  const employeeInfo = buildSlipEmployeeInfo(row, batchMonth, projectName);

  return buildSalarySlipHTML({
    employee: employeeInfo,
    fields,
    platforms: platformRows,
    projectName,
    branding,
    template,
  });
}
