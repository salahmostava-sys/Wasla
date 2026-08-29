import { addMonths, endOfMonth, format, isBefore, isValid, parseISO } from 'date-fns';

export type SalaryPaymentMethod = 'bank' | 'cash';
export type SalaryPaymentEligibilityReason = 'valid' | 'grace_period' | 'cash_only' | 'unknown';

export interface SalaryPaymentEligibility {
  kind: 'bank_eligible' | 'cash_only';
  reason: SalaryPaymentEligibilityReason;
  bankAllowed: boolean;
  cashAllowed: true;
  payrollReferenceDate: string;
  cashOnlyFrom: string | null;
}

const ISO_DATE_FORMAT = 'yyyy-MM-dd';

const payrollPeriodEnd = (monthYear: string): Date => {
  const monthStart = parseISO(`${monthYear}-01`);
  if (!/^\d{4}-\d{2}$/.test(monthYear) || !isValid(monthStart)) {
    throw new Error('Invalid payroll month. Expected YYYY-MM');
  }
  return endOfMonth(monthStart);
};

export const getSalaryPaymentEligibility = (
  residencyExpiry: string | null | undefined,
  monthYear: string,
): SalaryPaymentEligibility => {
  const referenceDate = payrollPeriodEnd(monthYear);
  const payrollReferenceDate = format(referenceDate, ISO_DATE_FORMAT);
  const expiryDate = residencyExpiry ? parseISO(residencyExpiry) : null;

  if (!expiryDate || !isValid(expiryDate)) {
    return {
      kind: 'bank_eligible',
      reason: 'unknown',
      bankAllowed: true,
      cashAllowed: true,
      payrollReferenceDate,
      cashOnlyFrom: null,
    };
  }

  const cashOnlyDate = addMonths(expiryDate, 2);
  const cashOnly = !isBefore(referenceDate, cashOnlyDate);
  if (cashOnly) {
    return {
      kind: 'cash_only',
      reason: 'cash_only',
      bankAllowed: false,
      cashAllowed: true,
      payrollReferenceDate,
      cashOnlyFrom: format(cashOnlyDate, ISO_DATE_FORMAT),
    };
  }

  return {
    kind: 'bank_eligible',
    reason: isBefore(expiryDate, referenceDate) ? 'grace_period' : 'valid',
    bankAllowed: true,
    cashAllowed: true,
    payrollReferenceDate,
    cashOnlyFrom: format(cashOnlyDate, ISO_DATE_FORMAT),
  };
};

export const isSalaryPaymentMethodAllowed = (
  eligibility: SalaryPaymentEligibility,
  method: SalaryPaymentMethod,
): boolean => method === 'cash' || eligibility.bankAllowed;

export const resolveSalaryPaymentMethod = ({
  eligibility,
  selectedMethod,
  hasIban,
}: {
  eligibility: SalaryPaymentEligibility;
  selectedMethod: unknown;
  hasIban: boolean;
}): SalaryPaymentMethod => {
  if (!eligibility.bankAllowed) return 'cash';
  if (selectedMethod === 'bank' || selectedMethod === 'cash') return selectedMethod;
  return hasIban ? 'bank' : 'cash';
};
