/**
 * Fields of a payroll row that a user can edit and that are persisted as a draft.
 * Structurally mirrors `Partial<Pick<SalaryRow, ...>>` in
 * modules/salaries/types/salary.types.ts, which asserts the match at compile time.
 */
export type SalaryDraftPatch = {
  platformOrders?: Record<string, number>;
  incentives?: number;
  sickAllowance?: number;
  violations?: number;
  customAdditions?: Record<string, number>;
  customDeductions?: Record<string, number>;
  transfer?: number;
  advanceDeduction?: number;
  externalDeduction?: number;
  platformIncome?: number;
  engineBaseSalary?: number;
  paymentMethod?: 'bank' | 'cash';
};
