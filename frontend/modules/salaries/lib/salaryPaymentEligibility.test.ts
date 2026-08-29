import { describe, expect, it } from 'vitest';
import {
  getSalaryPaymentEligibility,
  isSalaryPaymentMethodAllowed,
  resolveSalaryPaymentMethod,
} from './salaryPaymentEligibility';

describe('salary payment eligibility', () => {
  it.each([
    ['valid residency', '2026-12-31', '2026-08', 'bank_eligible'],
    ['expired one day', '2026-08-30', '2026-08', 'bank_eligible'],
    ['expired one month', '2026-07-31', '2026-08', 'bank_eligible'],
    ['just before two months', '2026-01-01', '2026-02', 'bank_eligible'],
    ['exactly two calendar months', '2025-12-28', '2026-02', 'cash_only'],
    ['more than two months', '2026-05-01', '2026-08', 'cash_only'],
  ] as const)('%s resolves from the payroll period end', (_caseName, expiry, month, expectedKind) => {
    expect(getSalaryPaymentEligibility(expiry, month).kind).toBe(expectedKind);
  });

  it('uses a historical payroll month instead of today', () => {
    expect(getSalaryPaymentEligibility('2025-12-31', '2025-12').kind).toBe('bank_eligible');
  });

  it('preserves explicit cash during the two-month grace period', () => {
    const eligibility = getSalaryPaymentEligibility('2026-07-31', '2026-08');
    expect(resolveSalaryPaymentMethod({ eligibility, selectedMethod: 'cash', hasIban: true })).toBe('cash');
  });

  it('rejects bank and resolves to cash after the two-month threshold', () => {
    const eligibility = getSalaryPaymentEligibility('2026-05-01', '2026-08');
    expect(isSalaryPaymentMethodAllowed(eligibility, 'bank')).toBe(false);
    expect(resolveSalaryPaymentMethod({ eligibility, selectedMethod: 'bank', hasIban: true })).toBe('cash');
  });
});
